import type {Context} from 'hono'
import {Buffer} from 'node:buffer'
import {reportingWeek} from '../shared/model'

export interface Env {
  DB: D1Database
  FILES?: R2Bucket
  ASSETS: Fetcher
  AUTH_PEPPER?: string
  AUTH_VAULT?: DurableObjectNamespace
  APP_ORIGIN?: string
  MS_TENANT_ID?: string
  MS_CLIENT_ID?: string
  MS_CLIENT_SECRET?: string
  GRAPH_TOKEN_KEY?: string
}
export interface Actor {
  id: string; username: string; name: string; role: 'ADMIN'|'USER'
  must_change: number; active: number; can_email: number; email: string|null
}
export type Bindings = {Bindings:Env;Variables:{actor:Actor;session:string}}
export type Ctx = Context<Bindings>
export type RecordData = Record<string,unknown>
export type Value = string|number|null
export class ApiError extends Error {
  constructor(public status:400|401|403|404|409|413|415|429|502|503, message:string) { super(message) }
}
export const fail = (status: ApiError['status'], message:string):never => {throw new ApiError(status,message)}
export const uid = () => crypto.randomUUID()
export const b64 = (bytes: ArrayBuffer|Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64')
export const random = (length=32) => Buffer.from(crypto.getRandomValues(new Uint8Array(length))).toString('base64url')
export const digest = async (value:string) => Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('base64url')
export const prep = (c:Ctx,sql:string,...values:Value[]) => c.env.DB.prepare(sql).bind(...values)
export async function rows<T=RecordData>(c:Ctx,sql:string,...values:Value[]) {
  return (await prep(c,sql,...values).all<T>()).results
}
export const one = <T=RecordData>(c:Ctx,sql:string,...values:Value[]) => prep(c,sql,...values).first<T>()
export const audit = (c:Ctx,event:string,entity:string,id:string|null,before:unknown=null,after:unknown=null,actor?:string|null) =>
  prep(c,'INSERT INTO audit_logs (id,actor_id,event,entity,entity_id,before_json,after_json) VALUES (?,?,?,?,?,?,?)',
    uid(),actor===undefined ? c.get('actor')?.id ?? null : actor,event,entity,id,
    before===null?null:JSON.stringify(before),after===null?null:JSON.stringify(after))
export function admin(c:Ctx) {
  if(c.get('actor').role !== 'ADMIN') fail(403,'Chức năng dành cho quản trị viên.')
}
export function canMail(c:Ctx) {
  if(c.get('actor').role!=='ADMIN' && !c.get('actor').can_email) fail(403,'Tài khoản chưa được cấp quyền gửi Outlook.')
}
export function scope(c:Ctx,alias='p'): [string,Value[]] {
  const actor = c.get('actor')
  return actor.role==='ADMIN' ? ['1=1',[]] : [alias+'.owner_id=?',[actor.id]]
}
export async function json(c:Ctx, limit=1250000):Promise<RecordData> {
  if(!c.req.header('Content-Type')?.toLowerCase().startsWith('application/json')) return fail(415,'Yêu cầu JSON.')
  const body = c.req.raw.body
  if(!body) return fail(400,'Thiếu nội dung.')
  const reader=body.getReader()
  const decoder=new TextDecoder()
  let value='', size=0
  for(;;) {
    const {value:chunk,done}=await reader.read()
    if(done) break
    size+=chunk.length
    if(size>limit) { await reader.cancel();return fail(413,'Yêu cầu vượt giới hạn dung lượng.') }
    value+=decoder.decode(chunk,{stream:true})
  }
  try { const parsed=JSON.parse(value+decoder.decode()); return object(parsed) }
  catch(e) { if(e instanceof ApiError) throw e; return fail(400,'Dữ liệu JSON không hợp lệ.') }
}
export function object(x:unknown):RecordData {
  if(x===null || typeof x!=='object' || Array.isArray(x)) return fail(400,'Dữ liệu không đúng cấu trúc.')
  return x as RecordData
}
export function str(x:unknown,max=200,required=false):string|null {
  if(x!=null && typeof x!=='string' && typeof x!=='number') return fail(400,'Giá trị văn bản không hợp lệ.')
  const v=String(x??'').trim().normalize('NFC')
  if((required&&!v)||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(v)) return fail(400,'Thiếu dữ liệu bắt buộc hoặc giá trị quá dài.')
  return v||null
}
export const required = (x:unknown,max=200) => str(x,max,true)!
export function date(x:unknown):string|null {
  const v=str(x,10)
  if(!v) return null
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v) return fail(400,'Ngày phải hợp lệ và có dạng YYYY-MM-DD.')
  return v
}
export function integer(x:unknown,min:number,max:number) {
  if((typeof x!=='number'&&typeof x!=='string') || !String(x).trim()) return fail(400,'Giá trị số không hợp lệ.')
  const n=Number(x)
  if(!Number.isSafeInteger(n)||n<min||n>max) return fail(400,'Giá trị số ngoài phạm vi cho phép.')
  return n
}
export function choice<T extends string>(x:unknown,values:readonly T[],fallback?:T):T {
  const v=(str(x,64)||fallback) as T
  if(!values.includes(v)) return fail(400,'Giá trị chọn không hợp lệ.')
  return v
}
export function bit(x:unknown, fallback=0) {
  return x==null||x==='' ? fallback : x===true||x===1||x==='1' ? 1 : x===false||x===0||x==='0' ? 0 : fail(400,'Trạng thái không hợp lệ.')
}
export function email(x:unknown) {
  const s=str(x,254)
  if(s&&!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/u.test(s)) return fail(400,'Địa chỉ email không hợp lệ.')
  return s
}
export const selectedWeek = (y:unknown,w:unknown) => {
  const now=reportingWeek()
  const year=integer(y||now.year,2000,2100)
  const week=integer(w||now.week,1,reportingWeek(year+'-12-28').week)
  return {year,week}
}
export const revision = (value:unknown,old:unknown) => {
  if(integer(value,1,10000000)!==old) fail(409,'Dữ liệu đã đổi. Tải lại rồi thực hiện lại.')
}
export function attachmentName(name:string) {
  return 'attachment; filename="download"; filename*=UTF-8\'\''+encodeURIComponent(name).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16))
}
export function guarded(c:Ctx,condition:string,values:Value[],statements:D1PreparedStatement[]) {
  const id=uid()
  return [
    prep(c,'INSERT INTO write_guards(id,ok) SELECT ?, CASE WHEN ('+condition+') THEN 1 ELSE 0 END',id,...values),
    ...statements,prep(c,'DELETE FROM write_guards WHERE id=?',id)
  ]
}
