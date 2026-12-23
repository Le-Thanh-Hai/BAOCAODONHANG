import {Hono} from 'hono'
import {localDate} from '../shared/model'
import {type Bindings,type Ctx,type RecordData,type Value,audit,choice,date,fail,guarded,integer,json,one,prep,required,revision,rows,scope,str,uid} from './core'

export const orders=new Hono<Bindings>()
export interface OrderData {
  tech_code:string|null; request_no:string|null; order_no:string|null; part_no:string|null; part_name:string|null
  title:string; owner_id:string; plan_type:string|null; stage_id:number; order_type_id:string|null; material_type_id:string|null
  note:string|null; source_ref:string|null
}
export const orderSelect=`SELECT p.*,u.username owner_username,u.name owner,pl.code plan,s.name stage,
  (SELECT group_concat(number,' | ') FROM contracts WHERE part_id=p.id AND deleted_at IS NULL) contract_numbers,
  (SELECT min(expected_on) FROM contracts WHERE part_id=p.id AND deleted_at IS NULL) contract_expected,
  (SELECT max(signed_on) FROM contracts WHERE part_id=p.id AND deleted_at IS NULL) contract_signed,
  (SELECT printf('%04d-W%02d',r.year,r.week) FROM weekly_report_items i JOIN weekly_reports r ON r.id=i.report_id
   WHERE i.part_id=p.id ORDER BY r.year DESC,r.week DESC LIMIT 1) latest_week
  FROM order_parts p JOIN users u ON u.id=p.owner_id JOIN procurement_stages s ON s.id=p.stage_id
  LEFT JOIN catalog_entries pl ON pl.id=p.plan_type`
const overdue=`EXISTS(SELECT 1 FROM contracts c WHERE c.part_id=p.id AND c.deleted_at IS NULL AND (
  (c.delivered_on IS NULL AND c.expected_on<>'' AND c.expected_on<? AND NOT EXISTS(SELECT 1 FROM deliveries d WHERE d.contract_id=c.id AND d.deleted_at IS NULL))
  OR EXISTS(SELECT 1 FROM deliveries d WHERE d.contract_id=c.id AND d.deleted_at IS NULL AND d.delivered_on IS NULL AND d.expected_on<>'' AND d.expected_on<?)))`
const sortColumns:Record<string,string>={updated:'p.updated_at',title:'p.title',order:'p.order_no',tech:'p.tech_code',stage:'p.stage_id',owner:'u.name',created:'p.created_at'}
export function orderWhere(c:Ctx,input:RecordData) {
  const [visible,values]=scope(c)
  const conditions=['p.deleted_at IS NULL',visible]
  const q=str(input.q,180)
  if(q) {
    conditions.push("instr(lower(coalesce(p.tech_code,'')||' '||coalesce(p.request_no,'')||' '||coalesce(p.order_no,'')||' '||p.title||' '||coalesce(p.part_name,'')),lower(?))>0")
    values.push(q)
  }
  for(const [key,field] of [['owner','p.owner_id'],['tech','p.tech_code'],['plan','pl.code'],['stage','p.stage_id'],['order_type','p.order_type_id'],['material','p.material_type_id']]) {
    const v=str(input[key],150)
    if(v) {conditions.push(field+'=?');values.push(key==='stage'?integer(v,1,10):v)}
  }
  const supplier=str(input.supplier,100)
  const number=str(input.contract,150)
  const delivery=choice(input.delivery,['ALL','PENDING','PARTIAL','DELIVERED','ACCEPTANCE','PAYMENT'] as const,'ALL')
  const from=date(input.from),to=date(input.to)
  if(from&&to&&from>to) fail(400,'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.')
  if(from) {conditions.push("substr(p.created_at,1,10)>=?");values.push(from)}
  if(to) {conditions.push("substr(p.created_at,1,10)<=?");values.push(to)}
  if(supplier) {conditions.push('EXISTS(SELECT 1 FROM contracts c WHERE c.part_id=p.id AND c.supplier_id=? AND c.deleted_at IS NULL)');values.push(supplier)}
  if(number) {conditions.push('EXISTS(SELECT 1 FROM contracts c WHERE c.part_id=p.id AND instr(lower(c.number),lower(?))>0 AND c.deleted_at IS NULL)');values.push(number)}
  const anyDone="EXISTS(SELECT 1 FROM deliveries d WHERE d.contract_id=c.id AND d.deleted_at IS NULL AND d.delivered_on IS NOT NULL)"
  const anyOpen="EXISTS(SELECT 1 FROM deliveries d WHERE d.contract_id=c.id AND d.deleted_at IS NULL AND d.delivered_on IS NULL)"
  const done="((c.delivered_on IS NOT NULL OR "+anyDone+") AND NOT "+anyOpen+")"
  const facets={ALL:'1=1',PENDING:'(c.delivered_on IS NULL AND NOT '+anyDone+')',PARTIAL:'('+anyDone+' AND '+anyOpen+')',
    DELIVERED:done,ACCEPTANCE:done+" AND c.acceptance='PENDING'",PAYMENT:"c.acceptance='ACCEPTED' AND c.payment!='PAID'"}
  if(delivery!=='ALL') conditions.push('EXISTS(SELECT 1 FROM contracts c WHERE c.part_id=p.id AND c.deleted_at IS NULL AND '+facets[delivery]+')')
  if(input.overdue==='1'||input.overdue===true) {
    conditions.push('p.stage_id NOT IN (7,10)',overdue)
    values.push(localDate(),localDate())
  }
  return {where:conditions.join(' AND '),values}
}
export async function getPart(c:Ctx,id:string) {
  const [filter,args]=scope(c)
  const part=await one<RecordData&{id:string;revision:number;owner_id:string;stage_id:number}>(c,orderSelect+' WHERE p.id=? AND p.deleted_at IS NULL AND '+filter,id,...args)
  if(!part) return fail(404,'Không tìm thấy đơn hàng trong phạm vi truy cập.')
  return part
}
async function catalogId(c:Ctx,value:unknown,category:string,previous?:unknown) {
  const id=str(value,100)
  if(id&&id!==previous&&!await one(c,'SELECT id FROM catalog_entries WHERE id=? AND category=? AND active=1',id,category)) return fail(400,'Danh mục đã khóa hoặc không đúng loại.')
  return id
}
export async function orderData(c:Ctx,b:RecordData,previous?:RecordData,allowInactiveOwner=false):Promise<OrderData> {
  const actor=c.get('actor')
  const requested=str(b.owner_id,100)
  if(actor.role!=='ADMIN'&&requested&&requested!==actor.id) return fail(403,'Chỉ quản trị viên có thể giao đơn hàng cho người khác.')
  const owner_id=actor.role==='ADMIN' ? requested||actor.id : actor.id
  const stage_id=integer(b.stage_id??1,1,10)
  if(owner_id!==previous?.owner_id && !await one(c,'SELECT id FROM users WHERE id=? AND (?=1 OR active=1) AND deleted_at IS NULL',owner_id,Number(allowInactiveOwner))) return fail(400,'Người thực hiện không hoạt động.')
  if(stage_id!==previous?.stage_id && !await one(c,'SELECT id FROM procurement_stages WHERE id=? AND active=1',stage_id)) return fail(400,'Giai đoạn không tồn tại hoặc đã khóa.')
  const emptySourcePlan=(allowInactiveOwner||Boolean(previous?.source_ref))&&!b.plan_type
  const plan_type=emptySourcePlan?null:await catalogId(c,b.plan_type || 'type-kh','plan',previous?.plan_type)
  return {
    tech_code:str(b.tech_code,180),request_no:str(b.request_no,160),order_no:str(b.order_no,120),part_no:str(b.part_no,120),
    part_name:str(b.part_name,1200),title:required(b.title,700),owner_id,plan_type,stage_id,
    order_type_id:await catalogId(c,b.order_type_id,'order_type',previous?.order_type_id),
    material_type_id:await catalogId(c,b.material_type_id,'material',previous?.material_type_id),note:str(b.note,4000),
    source_ref:previous?.source_ref?String(previous.source_ref):str(b.source_ref,80)
  }
}
const headerKey=(data:OrderData,id:string)=>data.order_no?'order:'+data.order_no.toUpperCase():
  data.request_no?'request:'+data.request_no.toUpperCase():'draft:'+id
const partKey=(data:OrderData,id:string)=>data.source_ref?'source:'+data.source_ref.toUpperCase():
  !data.order_no&&!data.request_no?'draft:'+id:
  JSON.stringify([data.part_no,data.tech_code,data.request_no].map(value=>value?.toUpperCase()??''))
export function findExisting(c:Ctx,data:OrderData) {
  if(data.source_ref) return one(c,'SELECT id FROM order_parts WHERE source_ref=? COLLATE NOCASE',data.source_ref)
  if(!data.order_no&&!data.request_no) return Promise.resolve(null)
  return one(c,'SELECT p.id FROM order_parts p JOIN order_headers h ON h.id=p.order_id WHERE h.business_key=? AND p.part_key=?',headerKey(data,''),partKey(data,''))
}
function header(c:Ctx,data:OrderData,id:string) {
  const key=headerKey(data,id),actor=c.get('actor').id
  return prep(c,`INSERT INTO order_headers(id,business_key,request_no,order_no,title,created_by,updated_by) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(business_key) DO NOTHING`,uid(),key,data.request_no,data.order_no,data.title,actor,actor)
}
function stageEntry(c:Ctx,id:string,stage:number,b:RecordData={}) {
  const start=date(b.start_on),end=date(b.finish_on)
  if(start&&end&&end<start) fail(400,'Ngày kết thúc giai đoạn phải từ ngày bắt đầu.')
  return prep(c,`INSERT INTO stage_history(id,part_id,stage_id,start_on,finish_on,description,note,created_by) VALUES (?,?,?,?,?,?,?,?)`,
    uid(),id,stage,start,end,str(b.description,5000),str(b.note,4000),c.get('actor').id)
}
export function insertPart(c:Ctx,id:string,data:OrderData,event='CREATE') {
  const actor=c.get('actor').id
  return [
    header(c,data,id),prep(c,`INSERT INTO order_parts(id,order_id,part_key,${Object.keys(data).join(',')},created_by,updated_by)
     VALUES (?,(SELECT id FROM order_headers WHERE business_key=?),?,${Object.keys(data).map(()=>'?').join(',')},?,?)`,
    id,headerKey(data,id),partKey(data,id),...Object.values(data),actor,actor),
    stageEntry(c,id,data.stage_id),audit(c,event,'order',id,null,data)
  ]
}
export function updatePart(c:Ctx,id:string,data:OrderData,old:RecordData,event='UPDATE') {
  return guarded(c,'EXISTS(SELECT 1 FROM order_parts WHERE id=? AND revision=? AND deleted_at IS NULL)',[id,Number(old.revision)],[
    header(c,data,id),
    prep(c,`UPDATE order_parts SET order_id=(SELECT id FROM order_headers WHERE business_key=?),part_key=?,
    ${Object.keys(data).map(x=>x+'=?').join(',')},updated_at=CURRENT_TIMESTAMP,updated_by=?,revision=revision+1 WHERE id=?`,
    headerKey(data,id),partKey(data,id),...Object.values(data),c.get('actor').id,id),audit(c,event,'order',id,old,data)
  ])
}
orders.get('/orders',async c=>{
  const filter=orderWhere(c,c.req.query())
  const page=integer(c.req.query('page')||1,1,10000)
  const limit=integer(c.req.query('limit')||20,1,100)
  const sort=sortColumns[c.req.query('sort')||'updated']||sortColumns.updated
  const direction=c.req.query('direction')==='asc'?'ASC':'DESC'
  const [items,count]=await Promise.all([
    rows(c,orderSelect+' WHERE '+filter.where+' ORDER BY '+sort+' '+direction+',p.rowid DESC LIMIT ? OFFSET ?',...filter.values,limit,(page-1)*limit),
    one<{n:number}>(c,'SELECT count(*) n FROM order_parts p LEFT JOIN catalog_entries pl ON pl.id=p.plan_type WHERE '+filter.where,...filter.values)
  ])
  return c.json({items,total:count?.n??0,page,limit})
})
orders.post('/orders',async c=>{
  const b=await json(c,50000)
  const data=await orderData(c,{...b,source_ref:null})
  const id=uid()
  if(await findExisting(c,data)) return fail(409,'Đã có dòng cùng số đơn/YCMS, số phần và mã KT.')
  await c.env.DB.batch(insertPart(c,id,data))
  return c.json({id},201)
})
orders.get('/orders/:id',async c=>{
  const part=await getPart(c,c.req.param('id')),id=part.id
  const [stages,history,contracts,deliveries,attachments]=await Promise.all([
    rows(c,`SELECT h.*,u.name actor,s.name stage FROM stage_history h JOIN users u ON u.id=h.created_by
      JOIN procurement_stages s ON s.id=h.stage_id WHERE h.part_id=? ORDER BY h.rowid DESC`,id),
    rows(c,`SELECT i.id,r.year,r.week,i.revision,i.progress,i.obstacles,i.delay_reason,i.action_plan,i.expected_on,i.created_at,u.name actor
      FROM weekly_report_items i JOIN weekly_reports r ON r.id=i.report_id JOIN users u ON u.id=i.created_by WHERE i.part_id=?
      ORDER BY r.year DESC,r.week DESC,i.revision DESC`,id),
    rows(c,`SELECT ct.*,s.name supplier FROM contracts ct LEFT JOIN suppliers s ON s.id=ct.supplier_id WHERE ct.part_id=? AND ct.deleted_at IS NULL ORDER BY ct.signed_on DESC,ct.number`,id),
    rows(c,`SELECT d.* FROM deliveries d JOIN contracts ct ON ct.id=d.contract_id WHERE ct.part_id=? AND ct.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.installment`,id),
    rows(c,`SELECT id,name,mime,bytes,created_at,weekly_item_id,stage_item_id FROM attachments WHERE part_id=? AND deleted_at IS NULL ORDER BY created_at DESC`,id)
  ])
  return c.json({part,stages,history,contracts,deliveries,attachments})
})
orders.put('/orders/:id',async c=>{
  const part=await getPart(c,c.req.param('id')),b=await json(c,50000)
  revision(b.revision,part.revision)
  const data=await orderData(c,{...b,stage_id:part.stage_id,source_ref:part.source_ref},part)
  await c.env.DB.batch(updatePart(c,part.id,data,part))
  return c.json({id:part.id})
})
orders.post('/orders/:id/copy',async c=>{
  const part=await getPart(c,c.req.param('id'))
  const data=await orderData(c,{...part,request_no:null,order_no:null,source_ref:null,stage_id:1,owner_id:c.get('actor').id,
    title:(String(part.title).slice(0,675)+' (bản sao)')},part)
  const id=uid()
  await c.env.DB.batch(insertPart(c,id,data,'COPY'))
  return c.json({id},201)
})
orders.delete('/orders/:id',async c=>{
  const part=await getPart(c,c.req.param('id'))
  const ver=integer(c.req.query('revision'),1,10000000)
  revision(ver,part.revision)
  await c.env.DB.batch(guarded(c,'EXISTS(SELECT 1 FROM order_parts WHERE id=? AND revision=? AND deleted_at IS NULL)',[part.id,ver],[
    prep(c,'UPDATE order_parts SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=revision+1,updated_by=? WHERE id=?',c.get('actor').id,part.id),
    audit(c,'SOFT_DELETE','order',part.id,part)
  ]))
  return c.json({ok:true})
})
orders.post('/orders/:id/stage',async c=>{
  const part=await getPart(c,c.req.param('id')),b=await json(c,50000)
  revision(b.revision,part.revision)
  if(b.confirm!==true) return fail(400,'Cần xác nhận ghi nhận giai đoạn.')
  const stage=integer(b.stage_id,1,10)
  if(stage!==part.stage_id&&!await one(c,'SELECT id FROM procurement_stages WHERE id=? AND active=1',stage)) return fail(400,'Giai đoạn không tồn tại hoặc đã khóa.')
  await c.env.DB.batch(guarded(c,'EXISTS(SELECT 1 FROM order_parts WHERE id=? AND revision=? AND deleted_at IS NULL)',[part.id,part.revision],[
    prep(c,'UPDATE order_parts SET stage_id=?,updated_at=CURRENT_TIMESTAMP,revision=revision+1,updated_by=? WHERE id=?',stage,c.get('actor').id,part.id),
    stageEntry(c,part.id,stage,b),audit(c,'STAGE','order',part.id,{stage_id:part.stage_id},{stage_id:stage,...b})
  ]))
  return c.json({ok:true})
})
export function withOrderGuard(c:Ctx,part:Awaited<ReturnType<typeof getPart>>,ops:D1PreparedStatement[]) {
  return guarded(c,'EXISTS(SELECT 1 FROM order_parts WHERE id=? AND revision=? AND deleted_at IS NULL)',[part.id,part.revision],ops)
}
export async function contractData(c:Ctx,b:RecordData,old?:RecordData) {
  const supplier_id=str(b.supplier_id,100)
  if(supplier_id && supplier_id!==old?.supplier_id&&!await one(c,'SELECT id FROM suppliers WHERE id=? AND active=1',supplier_id)) return fail(400,'Nhà cung cấp không hoạt động.')
  return {
    number:required(b.number,240),signed_on:date(b.signed_on),supplier_id,
    value_vnd:b.value_vnd==null||b.value_vnd===''?null:integer(b.value_vnd,0,Number.MAX_SAFE_INTEGER),
    delivery_terms:str(b.delivery_terms,4000),expected_on:date(b.expected_on),delivered_on:date(b.delivered_on),
    acceptance:choice(b.acceptance,['PENDING','ACCEPTED'] as const,'PENDING'),
    payment:choice(b.payment,['PENDING','PARTIAL','PAID'] as const,'PENDING'),note:str(b.note,4000)
  }
}
export function contractInsert(c:Ctx,id:string,partId:string,data:Awaited<ReturnType<typeof contractData>>) {
  const actor=c.get('actor').id
  return prep(c,'INSERT INTO contracts(id,part_id,'+Object.keys(data).join(',')+',created_by,updated_by) VALUES ('+Array(Object.keys(data).length+4).fill('?').join(',')+')',
    id,partId,...Object.values(data),actor,actor)
}
async function getContract(c:Ctx,id:string,partId:string) {
  const x=await one<RecordData&{id:string;revision:number}>(c,'SELECT * FROM contracts WHERE id=? AND part_id=? AND deleted_at IS NULL',id,partId)
  if(!x) return fail(404,'Không tìm thấy hợp đồng.')
  return x
}
orders.post('/orders/:id/contracts',async c=>{
  const part=await getPart(c,c.req.param('id')), data=await contractData(c,await json(c,50000)),id=uid()
  await c.env.DB.batch(withOrderGuard(c,part,[contractInsert(c,id,part.id,data),audit(c,'CREATE','contract',id,null,data)]))
  return c.json({id},201)
})
orders.put('/orders/:id/contracts/:contract',async c=>{
  const part=await getPart(c,c.req.param('id')),old=await getContract(c,c.req.param('contract'),part.id)
  const b=await json(c,50000)
  revision(b.revision,old.revision)
  const data=await contractData(c,b,old)
  await c.env.DB.batch(withOrderGuard(c,part,guarded(c,'EXISTS(SELECT 1 FROM contracts WHERE id=? AND revision=? AND deleted_at IS NULL)',[old.id,old.revision],[
    prep(c,'UPDATE contracts SET '+Object.keys(data).map(x=>x+'=?').join(',')+',updated_at=CURRENT_TIMESTAMP,updated_by=?,revision=revision+1 WHERE id=?',
      ...Object.values(data),c.get('actor').id,old.id),audit(c,'UPDATE','contract',old.id,old,data)
  ])))
  return c.json({id:old.id})
})
orders.delete('/orders/:id/contracts/:contract',async c=>{
  const part=await getPart(c,c.req.param('id')),old=await getContract(c,c.req.param('contract'),part.id)
  revision(c.req.query('revision'),old.revision)
  await c.env.DB.batch(withOrderGuard(c,part,guarded(c,'EXISTS(SELECT 1 FROM contracts WHERE id=? AND revision=? AND deleted_at IS NULL)',[old.id,old.revision],[
    prep(c,'UPDATE contracts SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,updated_by=?,revision=revision+1 WHERE id=?',c.get('actor').id,old.id),
    audit(c,'SOFT_DELETE','contract',old.id,old)
  ])))
  return c.json({ok:true})
})
async function deliveryWrite(c:Ctx) {
  const part=await getPart(c,required(c.req.param('id'))),ct=await getContract(c,required(c.req.param('contract')),part.id),requested=c.req.param('delivery')
  const old=requested?await one<RecordData&{id:string;revision:number}>(c,'SELECT * FROM deliveries WHERE id=? AND contract_id=? AND deleted_at IS NULL',requested,ct.id):null
  if(requested&&!old) return fail(404,'Không tìm thấy đợt giao.')
  const b=c.req.method==='DELETE'?{}:await json(c,25000)
  if(old) revision(c.req.method==='DELETE'?c.req.query('revision'):b.revision,old.revision)
  const id=old?.id||uid(),actor=c.get('actor').id
  let statements:D1PreparedStatement[]
  if(c.req.method==='DELETE') statements=[prep(c,'UPDATE deliveries SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,updated_by=?,revision=revision+1 WHERE id=?',actor,id),audit(c,'SOFT_DELETE','delivery',id,old)]
  else {
    const data={installment:integer(b.installment,1,10000),expected_on:date(b.expected_on),delivered_on:date(b.delivered_on),note:str(b.note,4000)}
    if(old) statements=[prep(c,'UPDATE deliveries SET installment=?,expected_on=?,delivered_on=?,note=?,updated_at=CURRENT_TIMESTAMP,updated_by=?,revision=revision+1 WHERE id=?',...Object.values(data),actor,id),audit(c,'UPDATE','delivery',id,old,data)]
    else statements=[prep(c,'INSERT INTO deliveries(id,contract_id,installment,expected_on,delivered_on,note,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?)',id,ct.id,...Object.values(data),actor,actor),audit(c,'CREATE','delivery',id,null,data)]
  }
  if(old) statements=guarded(c,'EXISTS(SELECT 1 FROM deliveries WHERE id=? AND revision=? AND deleted_at IS NULL)',[id,old.revision],statements)
  await c.env.DB.batch(withOrderGuard(c,part,guarded(c,'EXISTS(SELECT 1 FROM contracts WHERE id=? AND deleted_at IS NULL)',[ct.id],statements)))
  return c.json({id},old?200:201)
}
orders.post('/orders/:id/contracts/:contract/deliveries',deliveryWrite)
orders.put('/orders/:id/contracts/:contract/deliveries/:delivery',deliveryWrite)
orders.delete('/orders/:id/contracts/:contract/deliveries/:delivery',deliveryWrite)
