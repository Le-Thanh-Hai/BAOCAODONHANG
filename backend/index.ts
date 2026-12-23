import {Hono} from 'hono'
import {authRoutes,authenticate} from './auth'
import {ApiError,type Bindings,fail,uid} from './core'
import {directory} from './directory'
import {orders} from './orders'
import {reports} from './reports'
import {files} from './files'
import {imports} from './imports'
import {exportsRoutes} from './exports'
import {outlook} from './outlook'
import {backup} from './backup'
export {CredentialVault} from './credential-vault'

const app=new Hono<Bindings>().basePath('/api')
app.use('*',async(c,next)=>{
  c.header('Cache-Control','private, no-store')
  c.header('X-Content-Type-Options','nosniff')
  c.header('Referrer-Policy','no-referrer')
  const method=c.req.method
  if(method!=='GET'&&method!=='HEAD') {
    const origin=c.req.header('Origin'),expected=c.env.APP_ORIGIN||new URL(c.req.url).origin
    if(origin!==expected || c.req.header('Sec-Fetch-Site')==='cross-site') return fail(403,'Nguồn yêu cầu không hợp lệ.')
  }
  await next()
})
app.route('/auth',authRoutes)
app.use('*',async(c,next)=>{
  await authenticate(c)
  if(c.get('actor').must_change) return fail(403,'Phải đổi mật khẩu tạm thời trước khi sử dụng hệ thống.')
  await next()
})
for(const route of [directory,orders,reports,files,imports,exportsRoutes,outlook,backup]) app.route('/',route)
app.notFound(c=>c.json({error:'Không tìm thấy API.'},404))
app.onError((error,c)=>{
  if(error instanceof ApiError) return c.json({error:error.message},error.status)
  if(String(error.message).includes('last_admin')) return c.json({error:'Cần giữ ít nhất một quản trị viên đang hoạt động.'},409)
  if(/unique constraint|write_guards|constraint failed/i.test(error.message)) return c.json({error:'Dữ liệu bị trùng hoặc đã được cập nhật. Tải lại dữ liệu rồi thử lại.'},409)
  const id=uid()
  console.error(JSON.stringify({event:'REQUEST_FAILED',id,method:c.req.method,type:error.name,detail:/D1_ERROR|SQLITE/.test(error.message)?'DB_ERROR':'RUNTIME_ERROR'}))
  return c.json({error:'Hệ thống gặp lỗi. Mã tra cứu '+id},500)
})
export default app
