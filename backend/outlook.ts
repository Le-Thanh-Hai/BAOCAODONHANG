import {Hono} from 'hono'
import {Buffer} from 'node:buffer'
import {type Bindings,type Ctx,audit,b64,canMail,choice,digest,email,fail,json,one,prep,random,required,rows,str,uid} from './core'
import {MIME_XLSX,pdfReport,reportSheets,reportTitle,workbook} from './exports'

export const outlook=new Hono<Bindings>()
const GRAPH='https://graph.microsoft.com/v1.0'
const SCOPES='offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send'
const encoder=new TextEncoder()
interface Tokens {access_token:string;refresh_token:string;expires_at:number}
interface Connection {user_id:string;mailbox:string;encrypted_tokens:string}
function config(c:Ctx) {
  const {APP_ORIGIN,MS_TENANT_ID,MS_CLIENT_ID,MS_CLIENT_SECRET,GRAPH_TOKEN_KEY}=c.env
  const guid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if(!APP_ORIGIN||!/^https:\/\/[^/]+$/.test(APP_ORIGIN)||!MS_TENANT_ID||!guid.test(MS_TENANT_ID)||!MS_CLIENT_ID||
    !guid.test(MS_CLIENT_ID)||!MS_CLIENT_SECRET||!GRAPH_TOKEN_KEY||Buffer.from(GRAPH_TOKEN_KEY,'base64url').length!==32) return null
  return {root:'https://login.microsoftonline.com/'+MS_TENANT_ID+'/oauth2/v2.0',clientId:MS_CLIENT_ID,secret:MS_CLIENT_SECRET,
    redirect:APP_ORIGIN+'/api/outlook/callback',key:GRAPH_TOKEN_KEY,origin:APP_ORIGIN}
}
type Config=NonNullable<ReturnType<typeof config>>
function ready(c:Ctx) {
  return config(c)??fail(503,'Chưa cấu hình Microsoft Entra ID. Xem hướng dẫn quản trị.')
}
async function tokenKey(key:string) {
  return crypto.subtle.importKey('raw',Buffer.from(key,'base64url'),{name:'AES-GCM'},false,['encrypt','decrypt'])
}
async function seal(tokens:Tokens,conf:Config,user:string) {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(user)},await tokenKey(conf.key),encoder.encode(JSON.stringify(tokens)))
  return Buffer.from(iv).toString('base64url')+'.'+Buffer.from(data).toString('base64url')
}
async function openTokens(data:string,conf:Config,user:string):Promise<Tokens> {
  const [iv,sealed]=data.split('.')
  const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(iv,'base64url'),additionalData:encoder.encode(user)},await tokenKey(conf.key),Buffer.from(sealed,'base64url'))
  return JSON.parse(new TextDecoder().decode(result))
}
async function requestTokens(conf:Config,fields:Record<string,string>,old?:Tokens) {
  const response=await fetch(conf.root+'/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:conf.clientId,client_secret:conf.secret,scope:SCOPES,...fields}),signal:AbortSignal.timeout(12000)
  })
  if(!response.ok) return fail(502,'Microsoft từ chối cấp quyền. Kiểm tra cấu hình hoặc kết nối lại Outlook.')
  const body=await response.json() as {access_token?:string;refresh_token?:string;expires_in?:number}
  const refresh=body.refresh_token||old?.refresh_token
  if(!body.access_token||!refresh||!body.expires_in) return fail(502,'Microsoft chưa cấp mã truy cập Outlook cần thiết.')
  return {access_token:body.access_token,refresh_token:refresh,expires_at:Date.now()+body.expires_in*1000}
}
async function profile(access:string) {
  const response=await fetch(GRAPH+'/me?$select=mail,userPrincipalName',{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(12000)})
  if(!response.ok) return fail(502,'Không xác minh được tài khoản Outlook.')
  const body=await response.json() as {mail?:string;userPrincipalName?:string}
  return email(body.mail||body.userPrincipalName)||fail(502,'Microsoft chưa trả về địa chỉ hộp thư hợp lệ.')
}
async function access(c:Ctx,conf:Config) {
  const user=c.get('actor').id
  const conn=await one<Connection>(c,'SELECT * FROM outlook_connections WHERE user_id=?',user)
  if(!conn) return fail(409,'Kết nối tài khoản Microsoft trước khi gửi.')
  let tokens:Tokens
  try {tokens=await openTokens(conn.encrypted_tokens,conf,user)}
  catch {return fail(409,'Kết nối cũ không đọc được. Ngắt và kết nối Outlook lại.')}
  if(tokens.expires_at<Date.now()+60000) {
    tokens=await requestTokens(conf,{grant_type:'refresh_token',refresh_token:tokens.refresh_token},tokens)
    await prep(c,'UPDATE outlook_connections SET encrypted_tokens=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND encrypted_tokens=?',
      await seal(tokens,conf,user),user,conn.encrypted_tokens).run()
  }
  return {mailbox:conn.mailbox,access:tokens.access_token}
}
outlook.get('/outlook',async c=>{
  canMail(c)
  const user=c.get('actor')
  const conn=await one<{mailbox:string}>(c,'SELECT mailbox FROM outlook_connections WHERE user_id=?',user.id)
  const history=await rows(c,'SELECT id,subject,outcome,graph_request_id,created_at FROM email_logs WHERE user_id=? ORDER BY created_at DESC,rowid DESC LIMIT 50',user.id)
  return c.json({configured:!!config(c),mailbox:conn?.mailbox??null,history})
})
outlook.post('/outlook/connect',async c=>{
  canMail(c)
  const conf=ready(c),state=random(),verifier=random(),actor=c.get('actor')
  await c.env.DB.batch([
    prep(c,'DELETE FROM oauth_states WHERE expires_at<? OR session_hash=?',Date.now(),c.get('session')),
    prep(c,'INSERT INTO oauth_states(state_hash,user_id,session_hash,verifier,expires_at) VALUES (?,?,?,?,?)',
      await digest(state),actor.id,c.get('session'),verifier,Date.now()+600000)
  ])
  const params=new URLSearchParams({client_id:conf.clientId,response_type:'code',redirect_uri:conf.redirect,
    response_mode:'query',scope:SCOPES,state,code_challenge:await digest(verifier),code_challenge_method:'S256',prompt:'select_account'})
  return c.json({url:conf.root+'/authorize?'+params})
})
outlook.get('/outlook/callback',async c=>{
  canMail(c)
  const conf=ready(c),actor=c.get('actor')
  const state=str(c.req.query('state'),100),code=str(c.req.query('code'),6000)
  const returnTo=(result:string)=>c.redirect(conf.origin+'/?outlook='+result+'#outlook',303)
  if(!state||!code||c.req.query('error')) return returnTo('denied')
  const claimed=(await prep(c,`DELETE FROM oauth_states WHERE state_hash=? AND user_id=? AND session_hash=? AND expires_at>? RETURNING verifier`,
    await digest(state),actor.id,c.get('session'),Date.now()).run<{verifier:string}>()).results[0]
  if(!claimed) return returnTo('expired')
  try {
    const tokens=await requestTokens(conf,{grant_type:'authorization_code',code,redirect_uri:conf.redirect,code_verifier:claimed.verifier})
    const mailbox=await profile(tokens.access_token)
    await c.env.DB.batch([
      prep(c,`INSERT INTO outlook_connections(user_id,mailbox,encrypted_tokens) VALUES (?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET mailbox=excluded.mailbox,encrypted_tokens=excluded.encrypted_tokens,updated_at=CURRENT_TIMESTAMP`,
        actor.id,mailbox,await seal(tokens,conf,actor.id)),audit(c,'OUTLOOK_CONNECTED','user',actor.id)
    ])
    return returnTo('connected')
  } catch {
    await audit(c,'OUTLOOK_CONNECTION_FAILED','user',actor.id).run()
    return returnTo('failed')
  }
})
outlook.post('/outlook/test',async c=>{
  canMail(c)
  const active=await access(c,ready(c))
  return c.json({mailbox:await profile(active.access)})
})
outlook.delete('/outlook/connection',async c=>{
  canMail(c)
  const id=c.get('actor').id
  await c.env.DB.batch([prep(c,'DELETE FROM outlook_connections WHERE user_id=?',id),
    prep(c,'DELETE FROM oauth_states WHERE user_id=?',id),audit(c,'OUTLOOK_DISCONNECTED','user',id)])
  return c.json({ok:true})
})
const recipients=(value:unknown)=>String(value??'').split(/[,;\s]+/).filter(Boolean).map(x=>({emailAddress:{address:email(x)!}}))
outlook.post('/outlook/send',async c=>{
  canMail(c)
  const conf=ready(c),body=await json(c,50000),id=required(body.request_id,64)
  if(!/^[0-9a-f-]{36}$/i.test(id)) return fail(400,'Mã lần gửi không hợp lệ.')
  if(body.confirm!==true) return fail(400,'Xác nhận nội dung và người nhận trước khi gửi.')
  const user=c.get('actor').id
  const to=recipients(body.to),cc=recipients(body.cc),bcc=recipients(body.bcc)
  if(!to.length||to.length+cc.length+bcc.length>30) return fail(400,'Cần ít nhất một người nhận và tối đa 30 địa chỉ tổng cộng.')
  const subject=required(body.subject,220),content=required(body.message,12000)
  const kind=choice(body.kind,['orders','weekly','contracts','overdue'] as const,'orders')
  const selected=body.filters&&typeof body.filters==='object'&&!Array.isArray(body.filters)?body.filters as Record<string,unknown>:{}
  const format=choice(body.format,['none','xlsx','pdf','both'] as const,'xlsx')
  const previous=await one(c,'SELECT outcome FROM email_logs WHERE id=? AND user_id=?',id,user)
  if(previous) return c.json(previous)
  const active=await access(c,conf)
  const attachments=[]
  if(format!=='none') {
    const sheets=await reportSheets(c,kind,selected)
    const file= (name:string,contentType:string,bytes:Uint8Array)=>({'@odata.type':'#microsoft.graph.fileAttachment',name,contentType,contentBytes:b64(bytes)})
    if(format==='xlsx'||format==='both') attachments.push(file('mua-sam-'+kind+'.xlsx',MIME_XLSX,workbook(sheets)))
    if(format==='pdf'||format==='both') attachments.push(file('mua-sam-'+kind+'.pdf','application/pdf',await pdfReport(c,sheets[0],reportTitle(kind,selected))))
    if(attachments.reduce((n,x)=>n+x.contentBytes.length,0)>2900000) return fail(413,'Tệp đính kèm vượt giới hạn gửi trực tiếp. Hãy lọc báo cáo.')
  }
  const claim=await prep(c,`INSERT INTO email_logs(id,user_id,recipients_json,subject,outcome) VALUES (?,?,?,?,'PENDING') ON CONFLICT(id) DO NOTHING`,id,user,JSON.stringify({to,cc,bcc}),subject).run()
  if(!claim.meta.changes) return c.json({outcome:'PENDING'})
  let outcome='UNKNOWN',graphId:string|null=null
  try {
    const response=await fetch(GRAPH+'/me/sendMail',{
      method:'POST',headers:{Authorization:'Bearer '+active.access,'Content-Type':'application/json','client-request-id':id},
      body:JSON.stringify({message:{subject,body:{contentType:'Text',content},toRecipients:to,ccRecipients:cc,bccRecipients:bcc,attachments},saveToSentItems:true}),
      signal:AbortSignal.timeout(16000)
    })
    graphId=response.headers.get('request-id')
    outcome=response.status===202?'ACCEPTED':response.status>=500?'UNKNOWN':'FAILED'
  } catch { /* trạng thái không xác định được lưu để tránh gửi lặp */ }
  await c.env.DB.batch([
    prep(c,'UPDATE email_logs SET outcome=?,graph_request_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',outcome,graphId,id),
    audit(c,'EMAIL_SEND','email',id,null,{outcome,kind,format})
  ])
  return c.json({outcome,graph_request_id:graphId})
})
