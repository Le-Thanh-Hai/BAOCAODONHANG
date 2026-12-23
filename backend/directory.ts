import {Hono} from 'hono'
import {CATALOGS} from '../shared/model'
import {type Bindings,type Ctx,type RecordData,type Value,admin,audit,bit,choice,email,fail,json,one,prep,required,rows,str,uid} from './core'
import {normalizeUsername,temporaryPassword} from './auth'

export const directory=new Hono<Bindings>()
export const userColumns='u.id,u.username,u.name,u.email,u.department_id,d.name AS department,u.job_title,u.phone,u.role,u.active,u.can_email,u.must_change,u.created_at,u.updated_at,u.last_login_at,u.deleted_at'
export const selectUsers='SELECT '+userColumns+' FROM users u LEFT JOIN departments d ON d.id=u.department_id'
export async function memberData(c:Ctx,b:RecordData,old?:RecordData|null) {
  const dept=str(b.department_id,100)
  if(dept&&dept!==old?.department_id && !await one(c,'SELECT id FROM departments WHERE id=? AND active=1',dept)) fail(400,'Phòng/Ban không hoạt động.')
  return {
    username:normalizeUsername(b.username),name:required(b.name,150),email:email(b.email),department_id:dept,
    job_title:str(b.job_title,120),phone:str(b.phone,30),role:choice(b.role,['ADMIN','USER'] as const,'USER'),
    active:bit(b.active,1),can_email:bit(b.can_email)
  }
}
export function memberInsert(c:Ctx,id:string,data:Awaited<ReturnType<typeof memberData>>,hash:string) {
  return prep(c,`INSERT INTO users(id,username,name,email,department_id,job_title,phone,role,active,can_email,password_hash,created_by,updated_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,id,...Object.values(data),hash,c.get('actor').id,c.get('actor').id)
}
export function memberUpdate(c:Ctx,id:string,data:Awaited<ReturnType<typeof memberData>>) {
  return prep(c,`UPDATE users SET username=?,name=?,email=?,department_id=?,job_title=?,phone=?,role=?,active=?,can_email=?,
    updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND deleted_at IS NULL`,...Object.values(data),c.get('actor').id,id)
}
directory.get('/options',async c=>{
  const allow=c.get('actor').role==='ADMIN'
  const [owners,suppliers,departments,entries,stages,settings]=await Promise.all([
    rows(c,'SELECT id,name,username,active FROM users WHERE deleted_at IS NULL '+(allow?'':'AND id=?')+' ORDER BY name',...(allow?[]:[c.get('actor').id])),
    rows(c,'SELECT id,code,name,active FROM suppliers ORDER BY name'),
    allow?rows(c,'SELECT id,name,active FROM departments ORDER BY name'):Promise.resolve([]),
    rows(c,'SELECT id,category,code,name,active FROM catalog_entries ORDER BY category,name'),
    rows(c,'SELECT id,name,color,active FROM procurement_stages ORDER BY id'),
    rows<{key:string,value:string}>(c,'SELECT key,value FROM system_settings')
  ])
  return c.json({owners,suppliers,departments,entries,stages,settings:Object.fromEntries(settings.map(x=>[x.key,x.value]))})
})
directory.get('/members',async c=>{admin(c);return c.json(await rows(c,selectUsers+' WHERE u.deleted_at IS NULL ORDER BY u.name'))})
directory.post('/members',async c=>{
  admin(c)
  const data=await memberData(c,await json(c,25000))
  const id=uid()
  const {password,hash}=await temporaryPassword(c)
  await c.env.DB.batch([memberInsert(c,id,data,hash),audit(c,'CREATE','user',id,null,data)])
  return c.json({id,temporary_password:password},201)
})
directory.put('/members/:id',async c=>{
  admin(c)
  const id=c.req.param('id')
  const old=await one(c,selectUsers+' WHERE u.id=? AND u.deleted_at IS NULL',id)
  if(!old) return fail(404,'Không tìm thấy thành viên.')
  const data=await memberData(c,await json(c,25000),old)
  const accessChanged=data.active!==old.active||data.role!==old.role||data.can_email!==old.can_email
  await c.env.DB.batch([
    memberUpdate(c,id,data),audit(c,'UPDATE','user',id,old,data),
    ...(accessChanged?[prep(c,'DELETE FROM user_sessions WHERE user_id=?',id)]:[]),
    ...(!data.active||(!data.can_email&&data.role!=='ADMIN')?[prep(c,'DELETE FROM outlook_connections WHERE user_id=?',id)]:[])
  ])
  return c.json({ok:true})
})
directory.delete('/members/:id',async c=>{
  admin(c)
  const id=c.req.param('id')
  const old=await one(c,selectUsers+' WHERE u.id=? AND u.deleted_at IS NULL',id)
  if(!old) return fail(404,'Không tìm thấy thành viên.')
  if(await one(c,'SELECT id FROM order_parts WHERE owner_id=? AND deleted_at IS NULL LIMIT 1',id)) return fail(409,'Hãy chuyển các đơn hàng đang phụ trách trước khi xóa tài khoản.')
  await c.env.DB.batch([
    prep(c,'UPDATE users SET active=0,deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=?',c.get('actor').id,id),
    prep(c,'DELETE FROM user_sessions WHERE user_id=?',id),prep(c,'DELETE FROM outlook_connections WHERE user_id=?',id),audit(c,'SOFT_DELETE','user',id,old)
  ])
  return c.json({ok:true})
})
directory.post('/members/:id/reset',async c=>{
  admin(c)
  const id=c.req.param('id')
  if(!await one(c,'SELECT id FROM users WHERE id=? AND deleted_at IS NULL',id)) return fail(404,'Không tìm thấy thành viên.')
  const {password,hash}=await temporaryPassword(c)
  await c.env.DB.batch([
    prep(c,'UPDATE users SET password_hash=?,must_change=1,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=?',hash,c.get('actor').id,id),
    prep(c,'DELETE FROM user_sessions WHERE user_id=?',id),prep(c,'DELETE FROM outlook_connections WHERE user_id=?',id),audit(c,'PASSWORD_RESET','user',id)
  ])
  return c.json({temporary_password:password})
})
directory.get('/suppliers',async c=>{
  const q=str(c.req.query('q'),120)
  return c.json(await rows(c,'SELECT * FROM suppliers WHERE (? IS NULL OR instr(lower(name),lower(?))>0 OR instr(lower(code),lower(?))>0) '+(c.get('actor').role==='ADMIN'?'':'AND active=1')+' ORDER BY name LIMIT 3000',q,q,q))
})
directory.get('/suppliers/:id/contracts',async c=>{
  const mine=c.get('actor')
  return c.json(await rows(c,`SELECT ct.id,ct.number,ct.signed_on,ct.value_vnd,p.id AS part_id,p.order_no,p.title
    FROM contracts ct JOIN order_parts p ON p.id=ct.part_id WHERE ct.supplier_id=? AND ct.deleted_at IS NULL AND p.deleted_at IS NULL
    AND (?='ADMIN' OR p.owner_id=?) ORDER BY ct.signed_on DESC LIMIT 1000`,c.req.param('id'),mine.role,mine.id))
})
directory.post('/directory/:kind',writeDirectory)
directory.put('/directory/:kind/:id',writeDirectory)
async function writeDirectory(c:Ctx) {
  admin(c)
  const kind=c.req.param('kind')
  const table=kind==='suppliers'?'suppliers':kind==='departments'?'departments':kind==='stages'?'procurement_stages':kind==='catalog'?'catalog_entries':null
  if(!table) return fail(404,'Danh mục không tồn tại.')
  const requested=c.req.param('id')
  if(kind==='stages'&&!requested) return fail(400,'Mã giai đoạn được quản lý theo quy trình.')
  const id=requested||uid()
  const old=requested?await one(c,'SELECT * FROM '+table+' WHERE id=?',id):null
  if(requested&&!old) return fail(404,'Không tìm thấy bản ghi.')
  const b=await json(c,32000)
  const data:Record<string,Value>={name:required(b.name,200),active:bit(b.active,1)}
  if(kind==='stages') {
    if(data.name!==old?.name) return fail(400,'Tên giai đoạn cố định theo quy trình. Có thể đổi trạng thái sử dụng.')
  }
  if(kind==='catalog') {
    const category=choice(b.category,Object.keys(CATALOGS))
    if(old && old.category!==category) return fail(400,'Giữ nguyên loại danh mục khi sửa.')
    Object.assign(data,{category,code:required(b.code,60)})
    if(old && ['type-kh','type-ps','delivery-pending','delivery-partial','delivery-done','payment-pending','payment-partial','payment-paid'].includes(id)
      && (old.code!==data.code || data.active!==1)) return fail(400,'Mã dùng chung của quy trình được giữ cố định.')
  }
  if(kind==='suppliers') Object.assign(data,{
    code:required(b.code,60),country:str(b.country,100),contact:str(b.contact,150),email:email(b.email),phone:str(b.phone,40),
    address:str(b.address,350),service_group:str(b.service_group,160),note:str(b.note,2000)
  })
  const columns=Object.keys(data),values=Object.values(data),actor=c.get('actor').id
  const stmt=old?prep(c,'UPDATE '+table+' SET '+columns.map(x=>x+'=?').join(',')+',updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=?',...values,actor,id)
    :prep(c,'INSERT INTO '+table+'(id,'+columns.join(',')+',created_by,updated_by) VALUES ('+Array(columns.length+3).fill('?').join(',')+')',id,...values,actor,actor)
  await c.env.DB.batch([stmt,audit(c,old?'UPDATE':'CREATE',table,id,old,data)])
  return c.json({id},old?200:201)
}
directory.get('/audit',async c=>{
  admin(c)
  const event=str(c.req.query('event'),100)
  const page=Math.max(1,Math.min(1000,Number(c.req.query('page'))||1))
  return c.json(await rows(c,`SELECT a.*,u.name actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
    WHERE (? IS NULL OR a.event=?) ORDER BY a.created_at DESC,a.rowid DESC LIMIT 100 OFFSET ?`,event,event,(page-1)*100))
})
directory.put('/settings',async c=>{
  admin(c)
  const b=await json(c,20000)
  const values:Record<string,string>={name:required(b.name,100),organization:required(b.organization,100),logo:str(b.logo,6)||''}
  if(values.logo&&!/^[\p{L}\p{N}]{1,6}$/u.test(values.logo)) return fail(400,'Ký hiệu logo gồm tối đa 6 chữ hoặc số.')
  for (const f of ['report_year','report_week','warn_days']) {
    const v=str(b[f],4)
    if(v&&!/^\d+$/.test(v)) return fail(400,'Thông số cấu hình phải là số.')
    values[f]=v??''
  }
  const {report_year:y,report_week:w,warn_days:d}=values
  if((!!y!==!!w)||(y&&(Number(y)<2000||Number(y)>2100||Number(w)<1||Number(w)>53))||!d||Number(d)<1||Number(d)>60) return fail(400,'Kiểm tra năm, tuần và số ngày cảnh báo.')
  const old=await rows(c,'SELECT key,value FROM system_settings')
  await c.env.DB.batch([
    ...Object.entries(values).map(([key,value])=>prep(c,'UPDATE system_settings SET value=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE key=?',value,c.get('actor').id,key)),
    audit(c,'UPDATE','settings',null,old,values)
  ])
  return c.json({ok:true})
})
