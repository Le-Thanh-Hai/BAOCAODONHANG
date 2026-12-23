import {Hono} from 'hono'
import {type Bindings,admin,attachmentName,audit,fail,one,prep,str,uid} from './core'
import {getPart,withOrderGuard} from './orders'

export const files=new Hono<Bindings>()
const LIMIT=10*1024*1024
const accepted:Record<string,string>={
  pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'
}
function signature(file:Uint8Array,extension:string) {
  const start=(...bytes:number[])=>bytes.every((x,i)=>file[i]===x)
  const ascii=(a:number,b:number)=>new TextDecoder().decode(file.subarray(a,b))
  switch(extension) {
    case 'pdf': return ascii(0,5)==='%PDF-'
    case 'xlsx': case 'docx': return start(80,75,3,4)&&isOffice(file,extension==='xlsx'?'xl/workbook.xml':'word/document.xml')
    case 'png': return start(137,80,78,71,13,10,26,10)
    case 'jpg': case 'jpeg': return start(255,216,255)
    case 'webp': return ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP'
    default:return false
  }
}
function isOffice(file:Uint8Array,main:string) {
  if(file.length<22) return false
  const view=new DataView(file.buffer,file.byteOffset,file.byteLength)
  let end=file.length-22
  while(end>=Math.max(0,file.length-65557)&&view.getUint32(end,true)!==0x06054b50) end--
  if(end<Math.max(0,file.length-65557)) return false
  const count=view.getUint16(end+10,true)
  let offset=view.getUint32(end+16,true),types=false,document=false
  let total=0
  for(let index=0;index<count;index++) {
    if(offset+46>end||view.getUint32(offset,true)!==0x02014b50) return false
    const length=view.getUint16(offset+28,true)
    const name=new TextDecoder().decode(file.subarray(offset+46,offset+46+length))
    total+=view.getUint32(offset+24,true)
    if(total>60*1024*1024||name.includes('..')||name.includes('\\')||/vbaProject|activeX/i.test(name)) return false
    types ||= name==='[Content_Types].xml'
    document ||= name===main
    offset+=46+length+view.getUint16(offset+30,true)+view.getUint16(offset+32,true)
  }
  return types&&document
}
files.post('/orders/:id/attachments',async c=>{
  const part=await getPart(c,c.req.param('id')),bucket=c.env.FILES
  if(!bucket) return fail(503,'Chưa cấu hình kho tệp R2.')
  let name:string
  try {name=decodeURIComponent(c.req.header('X-File-Name')||'').normalize('NFC')} catch {return fail(400,'Tên tệp không hợp lệ.')}
  if(!name||name.length>180||/[\/\\\u0000-\u001f\u007f]/u.test(name)||name.startsWith('.')) return fail(400,'Tên tệp không hợp lệ.')
  const extension=name.split('.').at(-1)?.toLowerCase()||'',mime=accepted[extension]
  if(!mime) return fail(415,'Chỉ hỗ trợ PDF, XLSX, DOCX, PNG, JPG và WEBP.')
  const reader=c.req.raw.body?.getReader()
  if(!reader) return fail(400,'Chọn tệp cần đính kèm.')
  const chunks:Uint8Array[]=[]
  let size=0
  for(;;) {
    const {value,done}=await reader.read()
    if(done) break
    size+=value.length
    if(size>LIMIT) {await reader.cancel();return fail(413,'Tệp vượt quá 10 MB.')}
    chunks.push(value)
  }
  const bytes=new Uint8Array(size)
  let offset=0
  for(const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length}
  if(!signature(bytes,extension)) return fail(415,'Nội dung tệp không khớp định dạng được chọn.')
  const weekly=str(c.req.query('weekly'),80),stage=str(c.req.query('stage'),80)
  if(weekly&&stage) return fail(400,'Một tệp chỉ gắn với một mục báo cáo hoặc giai đoạn.')
  if(weekly&&!await one(c,'SELECT id FROM weekly_report_items WHERE id=? AND part_id=?',weekly,part.id)) return fail(404,'Phiên bản báo cáo không tồn tại.')
  if(stage&&!await one(c,'SELECT id FROM stage_history WHERE id=? AND part_id=?',stage,part.id)) return fail(404,'Phiên cập nhật giai đoạn không tồn tại.')
  const id=uid(),key='orders/'+part.id+'/'+id
  await bucket.put(key,bytes,{httpMetadata:{contentType:mime}})
  try {
    await c.env.DB.batch(withOrderGuard(c,part,[
      prep(c,`INSERT INTO attachments(id,part_id,weekly_item_id,stage_item_id,object_key,name,mime,bytes,created_by)
        VALUES (?,?,?,?,?,?,?,?,?)`,id,part.id,weekly,stage,key,name,mime,size,c.get('actor').id),
      audit(c,'UPLOAD','attachment',id,null,{part_id:part.id,name,bytes:size})
    ]))
  } catch(error) {
    await bucket.delete(key).catch(()=>undefined)
    throw error
  }
  return c.json({id},201)
})
files.get('/orders/:id/attachments/:attachment',async c=>{
  const part=await getPart(c,c.req.param('id'))
  const item=await one<{object_key:string;name:string;mime:string}>(c,`SELECT object_key,name,mime FROM attachments WHERE part_id=? AND id=? AND deleted_at IS NULL`,part.id,c.req.param('attachment'))
  if(!item||!c.env.FILES) return fail(404,'Không tìm thấy tệp.')
  const blob=await c.env.FILES.get(item.object_key)
  if(!blob) return fail(404,'Tệp không có trong kho dữ liệu.')
  await audit(c,'DOWNLOAD','attachment',c.req.param('attachment'),null,{part_id:part.id}).run()
  return new Response(blob.body,{headers:{'Content-Type':item.mime,'Content-Disposition':attachmentName(item.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
})
files.delete('/orders/:id/attachments/:attachment',async c=>{
  const part=await getPart(c,c.req.param('id')),id=c.req.param('attachment')
  if(!await one(c,'SELECT id FROM attachments WHERE part_id=? AND id=? AND deleted_at IS NULL',part.id,id)) return fail(404,'Không tìm thấy tệp.')
  await c.env.DB.batch(withOrderGuard(c,part,[
    prep(c,'UPDATE attachments SET deleted_at=CURRENT_TIMESTAMP WHERE part_id=? AND id=?',part.id,id),
    audit(c,'SOFT_DELETE','attachment',id,null,{part_id:part.id})
  ]))
  return c.json({ok:true})
})

files.put('/settings/logo',async c=>{
  admin(c)
  const bucket=c.env.FILES
  if(!bucket) return fail(503,'Chưa cấu hình R2.')
  const old=await one<{value:string}>(c,"SELECT value FROM system_settings WHERE key='logo_image'")
  const reader=c.req.raw.body?.getReader()
  if(!reader) return fail(400,'Chọn ảnh PNG.')
  const data=new Uint8Array(512*1024)
  let length=0
  for(;;) {
    const {value,done}=await reader.read()
    if(done) break
    if(length+value.length>data.length) {await reader.cancel();return fail(413,'Logo vượt 512 KB.')}
    data.set(value,length);length+=value.length
  }
  if(length<24||!signature(data,'png')) return fail(415,'Logo cần có định dạng PNG.')
  const key='branding/'+uid()+'.png'
  await bucket.put(key,data.subarray(0,length),{httpMetadata:{contentType:'image/png'}})
  try {
    await c.env.DB.batch([
      prep(c,"UPDATE system_settings SET value=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE key='logo_image'",key,c.get('actor').id),
      audit(c,'LOGO_UPDATED','settings',null,old?.value,key)
    ])
  } catch(e) {await bucket.delete(key).catch(()=>undefined);throw e}
  return c.json({ok:true})
})
files.get('/settings/logo',async c=>{
  const key=await one<{value:string}>(c,"SELECT value FROM system_settings WHERE key='logo_image'")
  const file=key?.value?await c.env.FILES?.get(key.value):null
  if(!file) return fail(404,'Chưa có logo.')
  return new Response(file.body,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
})
files.delete('/settings/logo',async c=>{
  admin(c)
  const old=await one<{value:string}>(c,"SELECT value FROM system_settings WHERE key='logo_image'")
  await c.env.DB.batch([
    prep(c,"UPDATE system_settings SET value='',updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE key='logo_image'",c.get('actor').id),
    audit(c,'LOGO_REMOVED','settings',null,old?.value)
  ])
  return c.json({ok:true})
})
