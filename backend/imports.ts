import {Hono} from 'hono'
import {ApiError,type Bindings,type Ctx,type RecordData,admin,audit,choice,fail,guarded,integer,json,object,one,prep,required,rows,selectedWeek,str,uid} from './core'
import {temporaryPassword} from './auth'
import {memberData,memberInsert,memberUpdate,selectUsers} from './directory'
import {contractData,contractInsert,findExisting,getPart,insertPart,orderData,updatePart} from './orders'
import {weekInsert} from './reports'

export const imports=new Hono<Bindings>()
type Kind='orders'|'members'
type Mode='add'|'skip'|'update'
type Lookups=Awaited<ReturnType<typeof lookups>>
const step=12
async function lookups(c:Ctx) {
  const [users,entries,departments,suppliers]=await Promise.all([
    rows(c,'SELECT id,name,username,active FROM users WHERE deleted_at IS NULL'),
    rows(c,'SELECT id,category,code,active FROM catalog_entries'),
    rows(c,'SELECT id,name,active FROM departments'),rows(c,'SELECT id,code,active FROM suppliers')
  ])
  return {users,entries,departments,suppliers}
}
function findBy(items:RecordData[],fields:string[],name:unknown,requiredMatch=false,active=true) {
  const key=str(name,200)
  if(!key) return null
  const matches=items.filter(x=>(!active||x.active===1)&&fields.some(f=>String(x[f]||'').normalize('NFC').toLocaleLowerCase('vi')===key.toLocaleLowerCase('vi')))
  if(matches.length!==1&&requiredMatch) return fail(400,'Không xác định được giá trị danh mục: '+key)
  return matches.length===1?String(matches[0].id):null
}
type Validation={
  action:'create'|'update'|'skip'; id:string; identity:string; label:string; old?:RecordData|null
  order?:Awaited<ReturnType<typeof orderData>>; member?:Awaited<ReturnType<typeof memberData>>
  contract?:Awaited<ReturnType<typeof contractData>>; report?:{year:number;week:number;progress:string}
}
async function validate(c:Ctx,row:RecordData,kind:Kind,mode:Mode,maps:Lookups):Promise<Validation> {
  const id=str(row.id,100),actor=c.get('actor')
  if(id&&mode!=='update') return fail(400,'Bỏ trống ID cập nhật hoặc chọn chế độ cập nhật.')
  if(kind==='members') {
    const old=id?await one(c,selectUsers+' WHERE u.id=? AND u.deleted_at IS NULL',id):null
    if(id&&!old) return fail(400,'ID thành viên không tồn tại.')
    if(old&&old.role!=='USER') return fail(400,'Chỉnh tài khoản quản trị trực tiếp trong màn hình thành viên.')
    if(old&&row.role&&row.role!=='USER') return fail(400,'Import danh sách áp dụng cho vai trò USER.')
    const member=await memberData(c,{...row,role:'USER',department_id:findBy(maps.departments,['name'],row.department,true)},old)
    const duplicate=maps.users.find(x=>x.username===member.username&&x.id!==id)
    if(duplicate&&!id&&mode==='skip') return {action:'skip',id:String(duplicate.id),identity:member.username,label:member.name}
    if(duplicate) return fail(409,'Username đã tồn tại.')
    if(!id&&mode==='update') return fail(400,'Chế độ cập nhật yêu cầu ID thành viên.')
    return {action:id?'update':'create',id:id||uid(),identity:member.username,label:member.name,member,old}
  }
  const old=id?await getPart(c,id):undefined
  if(mode==='update'&&!id) return fail(400,'Chế độ cập nhật yêu cầu ID đơn hàng.')
  const source=str(row.source_ref,80)
  if(source&&actor.role!=='ADMIN'&&!old) return fail(403,'Chỉ quản trị viên nhập mã dòng nguồn.')
  const owner=actor.role==='ADMIN' ? findBy(maps.users,['username','name'],row.owner,true,!source) : actor.id
  if(actor.role!=='ADMIN'&&row.owner&&findBy(maps.users.filter(x=>x.id===actor.id),['username','name'],row.owner,true)!==actor.id)
    return fail(403,'Chỉ được nhập đơn hàng của tài khoản đang đăng nhập.')
  const plan=findBy(maps.entries.filter(x=>x.category==='plan'),['code'],row.plan,true)||(source?'':'type-kh')
  if(old&&row.stage_id!=null&&row.stage_id!==''&&Number(row.stage_id)!==old.stage_id) return fail(400,'Đổi giai đoạn trong màn hình Theo dõi tiến độ.')
  const order=await orderData(c,{...row,owner_id:owner||old?.owner_id||actor.id,stage_id:old?.stage_id??row.stage_id,plan_type:plan,
    order_type_id:findBy(maps.entries.filter(x=>x.category==='order_type'),['code'],row.order_type,true),
    material_type_id:findBy(maps.entries.filter(x=>x.category==='material'),['code'],row.material_type,true),source_ref:old?.source_ref||source},old,!!source&&actor.role==='ADMIN')
  const identity=order.source_ref?'source:'+order.source_ref.toUpperCase():JSON.stringify([order.order_no,order.request_no,order.tech_code,order.part_no].map(v=>v?.toUpperCase()??''))
  const label=order.order_no||order.title
  if(!id&&!order.source_ref&&!order.order_no&&!order.request_no) return fail(400,'Cần số ĐH, số YCMS hoặc mã dòng nguồn.')
  const duplicate=await findExisting(c,order)
  if(duplicate&&duplicate.id!==id) {
    if(mode==='skip') return {action:'skip',id:String(duplicate.id),identity,label}
    return fail(409,'Đã có dòng trùng mã nguồn hoặc định danh nghiệp vụ.')
  }
  const entry:Validation={action:id?'update':'create',id:id||uid(),identity,label,old,order}
  if(str(row.contract_number,240)&&!old) {
    entry.contract=await contractData(c,{...row,number:row.contract_number,
      supplier_id:findBy(maps.suppliers,['code'],row.supplier_code,true)})
  }
  if(str(row.progress,8000)&&!old) {
    if(!row.week_year||!row.week_no) return fail(400,'Dòng báo cáo tuần cần năm và số tuần.')
    entry.report={...selectedWeek(row.week_year,row.week_no),progress:required(row.progress,8000)}
  }
  return entry
}
imports.post('/import/preview',async c=>{
  const b=await json(c,3000000),kind=choice(b.kind,['orders','members'] as const),mode=choice(b.mode,['add','skip','update'] as const)
  if(kind==='members') admin(c)
  if(!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>250) return fail(400,'Mỗi file cần 1–250 dòng dữ liệu.')
  const raw=b.rows.map(object),maps=await lookups(c),seen=new Set<string>(),checked=[]
  const messages=[]
  for(let index=0;index<raw.length;index++) {
    const r=raw[index],line=integer(r.line??index+2,2,100000)
    try {
      const result=await validate(c,r,kind,mode,maps)
      if(seen.has(result.identity)) {
        messages.push({line,action:mode==='skip'?'skip':'error',label:result.label,message:'Trùng dòng trong file.'})
        continue
      }
      seen.add(result.identity)
      messages.push({line,action:result.action,label:result.label,message:result.action==='skip'?'Đã tồn tại.':''})
      if(result.action!=='skip') checked.push({...r,line,preview_revision:result.old?.revision??null,preview_user_updated:result.old?.updated_at??null})
    } catch(error) {
      if(!(error instanceof ApiError)) throw error
      messages.push({line,action:'error',label:String(r.order_no??r.username??r.title??'').slice(0,150),message:error instanceof Error?error.message:'Dữ liệu không hợp lệ.'})
    }
  }
  const id=uid()
  if(checked.length) await c.env.DB.batch([
    prep(c,'DELETE FROM import_jobs WHERE expires_at<?',Date.now()),
    prep(c,'INSERT INTO import_jobs(id,user_id,kind,mode,rows_json,expires_at) VALUES (?,?,?,?,?,?)',
      id,c.get('actor').id,kind,mode,JSON.stringify(checked),Date.now()+3600000),
    audit(c,'IMPORT_PREVIEW',kind,id,null,{rows:raw.length,valid:checked.length,errors:messages.filter(x=>x.action==='error').length})
  ])
  return c.json({id:checked.length?id:null,rows:messages,valid:checked.length,errors:messages.filter(x=>x.action==='error').length})
})
imports.post('/import/:id/commit',async c=>{
  const id=c.req.param('id'),actor=c.get('actor').id,b=await json(c,4000),cursor=integer(b.cursor??0,0,250)
  const job=await one<{kind:Kind;mode:Mode;rows_json:string;cursor:number;committed_at:string|null}>(c,
    'SELECT kind,mode,rows_json,cursor,committed_at FROM import_jobs WHERE id=? AND user_id=? AND expires_at>?',id,actor,Date.now())
  if(!job) return fail(404,'Phiên nhập đã hết hạn hoặc không tồn tại.')
  if(job.kind==='members') admin(c)
  const data=JSON.parse(job.rows_json) as RecordData[]
  if(cursor!==job.cursor||job.committed_at) return c.json({cursor:job.cursor,total:data.length,done:!!job.committed_at,credentials:[]})
  const batch:D1PreparedStatement[]=[],credentials=[],maps=await lookups(c)
  const next=Math.min(cursor+step,data.length),done=next===data.length
  for(const r of data.slice(cursor,next)) {
    const v=await validate(c,r,job.kind,job.mode,maps)
    if(v.action==='skip') continue
    if(v.old&&(v.old.revision!=null&&v.old.revision!==r.preview_revision||v.member&&v.old.updated_at!==r.preview_user_updated)) return fail(409,'Dòng '+r.line+' đã thay đổi. Tạo lại bản xem trước.')
    if(v.member) {
      if(v.old) batch.push(memberUpdate(c,v.id,v.member),prep(c,'DELETE FROM user_sessions WHERE user_id=?',v.id),prep(c,'DELETE FROM outlook_connections WHERE user_id=? AND ?=0',v.id,v.member.can_email),audit(c,'IMPORT_UPDATE','user',v.id,v.old,v.member))
      else {
        const {hash,password}=await temporaryPassword(c)
        batch.push(memberInsert(c,v.id,v.member,hash),audit(c,'IMPORT_CREATE','user',v.id,null,v.member))
        credentials.push({username:v.member.username,password})
      }
    }
    if(v.order) {
      if(v.old) batch.push(...updatePart(c,v.id,v.order,v.old,'IMPORT_UPDATE'))
      else {
        batch.push(...insertPart(c,v.id,v.order,'IMPORT_CREATE'))
        if(v.contract) {
          const contractId=uid()
          batch.push(contractInsert(c,contractId,v.id,v.contract),audit(c,'IMPORT_CREATE','contract',contractId,null,v.contract))
        }
        if(v.report) batch.push(...weekInsert(c,v.id,v.report.year,v.report.week,v.report.progress).statements)
      }
    }
  }
  batch.push(prep(c,'UPDATE import_jobs SET cursor=?,committed_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id=?',next,Number(done),id))
  batch.push(audit(c,done?'IMPORT_COMPLETE':'IMPORT_CHUNK',job.kind,id,null,{cursor:next,total:data.length}))
  await c.env.DB.batch(guarded(c,'EXISTS(SELECT 1 FROM import_jobs WHERE id=? AND cursor=? AND committed_at IS NULL)',[id,cursor],batch))
  return c.json({cursor:next,total:data.length,done,credentials})
})
