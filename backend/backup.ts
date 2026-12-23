import {Hono} from 'hono'
import {strToU8,gzipSync} from 'fflate'
import {type Bindings,admin,attachmentName,audit,fail,one,prep,rows,uid} from './core'

export const backup=new Hono<Bindings>()
const tables=['roles','departments','procurement_stages','catalog_entries','suppliers','order_headers','order_parts','stage_history',
  'weekly_reports','weekly_report_items','contracts','deliveries','attachments','audit_logs','email_logs','system_settings'] as const
backup.get('/backup',async c=>{
  admin(c)
  return c.json(await rows(c,'SELECT b.id,b.bytes,b.created_at,u.name actor FROM backup_records b JOIN users u ON u.id=b.created_by ORDER BY b.created_at DESC LIMIT 100'))
})
backup.post('/backup',async c=>{
  admin(c)
  const bucket=c.env.FILES
  if(!bucket) return fail(503,'Chưa cấu hình R2.')
  const id=uid(),key='backups/'+id+'.json.gz'
  const queries=[
    prep(c,'SELECT id,username,name,email,department_id,job_title,phone,role,active,can_email,deleted_at,created_at,updated_at FROM users LIMIT 20001'),
    ...tables.map(t=>prep(c,'SELECT * FROM '+t+' LIMIT 20001'))
  ]
  const result=await c.env.DB.batch(queries)
  if(result.some(r=>r.results.length>20000)) return fail(400,'Số dòng vượt giới hạn bản sao nghiệp vụ. Sử dụng sao lưu Cloudflare D1.')
  const data=Object.fromEntries(['users',...tables].map((t,i)=>[t,result[i].results]))
  const body=gzipSync(strToU8(JSON.stringify({format:1,created_at:new Date().toISOString(),data})),{level:5})
  if(body.length>12*1024*1024) return fail(413,'Bản sao vượt giới hạn. Sử dụng sao lưu Cloudflare D1.')
  await bucket.put(key,body)
  try {
    await c.env.DB.batch([prep(c,'INSERT INTO backup_records(id,object_key,bytes,created_by) VALUES (?,?,?,?)',id,key,body.length,c.get('actor').id),
      audit(c,'BUSINESS_BACKUP','backup',id,null,{bytes:body.length})])
  } catch(error) {await bucket.delete(key).catch(()=>undefined);throw error}
  return c.json({id},201)
})
backup.get('/backup/:id',async c=>{
  admin(c)
  const id=c.req.param('id')
  const item=await one<{object_key:string}>(c,'SELECT object_key FROM backup_records WHERE id=?',id)
  if(!item||!c.env.FILES) return fail(404,'Không tìm thấy bản sao.')
  const file=await c.env.FILES.get(item.object_key)
  if(!file) return fail(404,'Tệp sao lưu không còn trong R2.')
  await audit(c,'BACKUP_DOWNLOAD','backup',id).run()
  return new Response(file.body,{headers:{'Content-Type':'application/gzip','Content-Disposition':attachmentName('mua-sam-'+id+'.json.gz')}})
})
