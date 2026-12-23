import {Hono} from 'hono'
import {getCookie,setCookie,deleteCookie} from 'hono/cookie'
import {type Bindings,type Ctx,type Actor,audit,digest,fail,json,one,prep,random,required,rows} from './core'
import {hashAccountPassword,matchesPassword} from './credential-vault'
import {setupRoutes} from './setup'

const COOKIE='__Host-procurement'
const SESSION_MS=8*3600000
export const authRoutes=new Hono<Bindings>().route('/',setupRoutes)
const cookieOptions={path:'/',secure:true,httpOnly:true,sameSite:'Lax' as const}

export async function authenticate(c:Ctx) {
  const token=getCookie(c,COOKIE)
  if(!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return fail(401,'Vui lòng đăng nhập.')
  const hash=await digest(token)
  const actor=await one<Actor>(c,`SELECT u.id,u.username,u.name,u.email,u.role,u.active,u.must_change,u.can_email
    FROM user_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.active=1 AND u.deleted_at IS NULL`,hash,Date.now())
  if(!actor) return fail(401,'Phiên đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập.')
  c.set('actor',actor)
  c.set('session',hash)
}
export function normalizeUsername(s:unknown) {
  const user=required(s,48).toLowerCase()
  if(!/^[a-z0-9][a-z0-9._-]{2,47}$/.test(user)) return fail(400,'Username gồm 3–48 ký tự a-z, 0-9, dấu chấm, gạch ngang hoặc gạch dưới.')
  return user
}
function validPassword(s:unknown) {
  const v=passwordValue(s)
  if(v.length<10 || !/[A-Z]/.test(v) || !/[a-z]/.test(v) || !/[0-9]/.test(v)) return fail(400,'Mật khẩu cần tối thiểu 10 ký tự, có chữ hoa, chữ thường và số.')
  return v
}
function passwordValue(x:unknown) {
  if(typeof x!=='string'||!x.length||x.length>128) return fail(400,'Mật khẩu không hợp lệ.')
  return x
}
async function throttle(c:Ctx,user:string) {
  const now=Date.now()
  const ip=c.req.header('CF-Connecting-IP') || 'local'
  const keys=await Promise.all([digest('login-user:'+user),digest('login-ip:'+ip)])
  const claims=keys.map(key=>prep(c,`INSERT INTO login_limits(key,until_ms,attempts) VALUES (?,?,1)
    ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN until_ms<=? THEN 1 ELSE attempts+1 END,
    until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END RETURNING attempts`,key,now+600000,now,now))
  const result=await c.env.DB.batch<{attempts:number}>(claims)
  if((result[0].results[0]?.attempts??0)>8 || (result[1].results[0]?.attempts??0)>60) fail(429,'Quá nhiều lần đăng nhập. Thử lại sau 10 phút.')
  return keys[0]
}
async function issue(c:Ctx,id:string,token:string) {
  setCookie(c,COOKIE,token,{...cookieOptions,maxAge:SESSION_MS/1000})
  return c.json({id})
}
authRoutes.post('/login',async c=>{
  const b=await json(c,6000)
  const user=normalizeUsername(b.username)
  const password=passwordValue(b.password)
  const loginKey=await throttle(c,user).catch((error:unknown)=>{
    if(error instanceof Error&&/no such table: login_limits/.test(error.message)) {
      return fail(409,'Website cần kích hoạt lần đầu. Anh tải lại trang để nhập mã kích hoạt.')
    }
    throw error
  })
  const account=await one<Actor&{password_hash:string;deleted_at:string|null}>(c,'SELECT * FROM users WHERE username=?',user)
  const match=await matchesPassword(c,password,account?.password_hash)
  if(!account || !match || !account.active || account.deleted_at) {
    await audit(c,'LOGIN_FAILED','user',null,null,null,null).run()
    return fail(401,'Tên đăng nhập hoặc mật khẩu không đúng.')
  }
  const token=random()
  const hash=await digest(token)
  await c.env.DB.batch([
    prep(c,`INSERT INTO user_sessions(token_hash,user_id,expires_at)
      SELECT ?,id,? FROM users WHERE id=? AND password_hash=? AND active=1 AND deleted_at IS NULL`,
      hash,Date.now()+SESSION_MS,account.id,account.password_hash),
    prep(c,'DELETE FROM user_sessions WHERE expires_at<=?',Date.now()),
    prep(c,'DELETE FROM login_limits WHERE key=? OR until_ms<?',loginKey,Date.now()),
    prep(c,'UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?',account.id),
    audit(c,'LOGIN','user',account.id,null,null,account.id)
  ])
  return issue(c,account.id,token)
})
authRoutes.get('/me',async c=>{ await authenticate(c);return c.json(c.get('actor')) })
authRoutes.post('/logout',async c=>{
  const token=getCookie(c,COOKIE)
  if(token) {
    const hash=await digest(token)
    const session=await one<{user_id:string}>(c,'SELECT user_id FROM user_sessions WHERE token_hash=?',hash)
    if(session) await c.env.DB.batch([prep(c,'DELETE FROM user_sessions WHERE token_hash=?',hash),audit(c,'LOGOUT','user',session.user_id,null,null,session.user_id)])
  }
  deleteCookie(c,COOKIE,cookieOptions)
  return c.json({ok:true})
})
authRoutes.post('/password',async c=>{
  await authenticate(c)
  const actor=c.get('actor')
  const b=await json(c,6000)
  const now=passwordValue(b.current),next=validPassword(b.password)
  if(now===next) return fail(400,'Mật khẩu mới phải khác mật khẩu hiện tại.')
  await throttle(c,actor.username)
  const previous=await one<{password_hash:string}>(c,'SELECT password_hash FROM users WHERE id=?',actor.id)
  if(!previous) return fail(400,'Mật khẩu hiện tại không đúng.')
  if(!await matchesPassword(c,now,previous.password_hash)) return fail(400,'Mật khẩu hiện tại không đúng.')
  const hash=await hashAccountPassword(c,next,previous.password_hash)
  const token=random()
  const key=await digest(token)
  const guard=random(18)
  await c.env.DB.batch([
    prep(c,'INSERT INTO write_guards(id,ok) SELECT ?, EXISTS(SELECT 1 FROM users WHERE id=? AND password_hash=? AND active=1 AND deleted_at IS NULL)',guard,actor.id,previous.password_hash),
    prep(c,'UPDATE users SET password_hash=?,must_change=0,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=?',hash,actor.id,actor.id),
    prep(c,'DELETE FROM user_sessions WHERE user_id=?',actor.id),
    prep(c,'INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES (?,?,?)',key,actor.id,Date.now()+SESSION_MS),
    audit(c,'PASSWORD_CHANGED','user',actor.id),
    prep(c,'DELETE FROM write_guards WHERE id=?',guard)
  ])
  return issue(c,actor.id,token)
})
authRoutes.get('/sessions',async c=>{
  await authenticate(c)
  return c.json(await rows(c,'SELECT created_at,expires_at,(token_hash=?) current FROM user_sessions WHERE user_id=? AND expires_at>? ORDER BY created_at DESC',c.get('session'),c.get('actor').id,Date.now()))
})
authRoutes.post('/sessions/revoke',async c=>{
  await authenticate(c)
  const id=c.get('actor').id
  await c.env.DB.batch([prep(c,'DELETE FROM user_sessions WHERE user_id=? AND token_hash!=?',id,c.get('session')),audit(c,'OTHER_SESSIONS_REVOKED','user',id)])
  return c.json({ok:true})
})
export async function temporaryPassword(c:Ctx) {
  const password=random(15)+'Aa9'
  return {password,hash:await hashAccountPassword(c,password)}
}
