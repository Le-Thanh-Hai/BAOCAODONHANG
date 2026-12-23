import {Hono} from 'hono'
import {Buffer} from 'node:buffer'
import {type Bindings,type Ctx,audit,fail,guarded,json,one,prep,rows,uid} from './core'
import {initializeVault} from './credential-vault'
import envelope from './setup-envelope.json'
import migrations from './setup-schema.json'

type SetupState='new'|'empty'|'ready'|'blocked'
type Seed={vaultId:string;pepper:string;accounts:{username:string;name:string;role:'ADMIN'|'USER';hash:string}[]}
const setupContext=new TextEncoder().encode('procurement-management/setup-v1')

async function setupState(c:Ctx):Promise<SetupState> {
  const tables=new Set((await rows<{name:string}>(c,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'"
  )).map(({name})=>name))
  if(![...tables].some(name=>name!=='d1_migrations')) {
    return tables.has('d1_migrations')&&await one(c,'SELECT 1 FROM d1_migrations LIMIT 1')?'blocked':'new'
  }
  if(!tables.has('users')) return 'blocked'
  if(await one(c,'SELECT 1 FROM users LIMIT 1')) return 'ready'
  if(!['system_settings','d1_migrations','write_guards'].every(name=>tables.has(name))) return 'blocked'
  if(await one(c,"SELECT 1 FROM system_settings WHERE key='auth_vault_id'")) return 'ready'
  const applied=new Set((await rows<{name:string}>(c,'SELECT name FROM d1_migrations')).map(({name})=>name))
  return migrations.every(({name})=>applied.has(name))?'empty':'blocked'
}

async function unlock(value:unknown):Promise<Seed> {
  const code=typeof value==='string'?value.trim():''
  if(!/^[A-Za-z0-9_-]{43}$/.test(code)) return fail(400,'Mã kích hoạt không đúng định dạng.')
  const bytes=Uint8Array.from(Buffer.from(code,'base64url'))
  const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
  try {
    const opened=await crypto.subtle.decrypt({
      name:'AES-GCM',iv:Uint8Array.from(Buffer.from(envelope.iv,'base64url')),additionalData:setupContext
    },key,Uint8Array.from(Buffer.from(envelope.payload,'base64url')))
    return JSON.parse(new TextDecoder().decode(opened)) as Seed
  } catch {
    return fail(403,'Mã kích hoạt không khớp với gói mã nguồn đang triển khai.')
  }
}

function migrationStatements(c:Ctx) {
  return [
    prep(c,`CREATE TABLE IF NOT EXISTS d1_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`),
    ...migrations.flatMap(({name,statements})=>[
      ...statements.map(sql=>prep(c,sql)),
      prep(c,'INSERT INTO d1_migrations(name) VALUES (?)',name)
    ])
  ]
}

export const setupRoutes=new Hono<Bindings>()
setupRoutes.get('/setup',async c=>{
  const state=await setupState(c)
  return c.json({needs_setup:state==='new'||state==='empty',blocked:state==='blocked'})
})
setupRoutes.post('/setup',async c=>{
  const state=await setupState(c)
  if(state==='ready') return fail(409,'Website đã có tài khoản. Anh có thể đăng nhập.')
  if(state==='blocked') return fail(409,'D1 có lược đồ cần đối soát trước khi khởi tạo.')
  const seed=await unlock((await json(c,1000)).code)
  const administrator=uid()
  const conditions="NOT EXISTS(SELECT 1 FROM users) AND NOT EXISTS(SELECT 1 FROM system_settings WHERE key='auth_vault_id')"
  const seedStatements=guarded(c,conditions,[],[
    prep(c,'INSERT INTO system_settings(key,value) VALUES (?,?)','auth_vault_id',seed.vaultId),
    ...seed.accounts.map(account=>prep(c,`INSERT INTO users(id,username,name,role,password_hash,must_change,created_by,updated_by)
      VALUES (?,?,?,?,?,1,?,?)`,account.role==='ADMIN'?administrator:uid(),account.username,account.name,account.role,
      account.hash,administrator,administrator)),
    audit(c,'BOOTSTRAP','user',administrator,null,{accounts:seed.accounts.length},administrator)
  ])
  await initializeVault(c,seed.vaultId,seed.pepper)
  try {
    const schema=state==='new'?migrationStatements(c):[]
    await c.env.DB.batch([...schema,...seedStatements])
  } catch(error) {
    if(await setupState(c)==='ready') return fail(409,'Website đã được khởi tạo. Anh có thể đăng nhập.')
    throw error
  }
  return c.json({accounts:seed.accounts.length},201)
})
