import {type Ctx,fail,one} from './core'
import {passwordHash,passwordVaultId,verifyPassword} from '../shared/credentials.mjs'

const dummyHash='argon2id$1$MDAwMDAwMDAwMDAwMDAwMA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

// Only the Worker's internal binding can address this object. No public route proxies to it.
export class CredentialVault {
  constructor(private readonly state:DurableObjectState) {}

  async fetch(request:Request):Promise<Response> {
    const path=new URL(request.url).pathname
    if(path==='/key'&&request.method==='PUT') {
      const value=await request.text()
      if(!/^[A-Za-z0-9_-]{64}$/.test(value)) return new Response(null,{status:400})
      const stored=await this.state.storage.transaction(async storage=>{
        const prior=await storage.get<string>('pepper')
        if(prior) return prior===value
        await storage.put('pepper',value)
        return true
      })
      return new Response(null,{status:stored?204:409})
    }
    if(request.method!=='POST'||(path!=='/hash'&&path!=='/verify')) return new Response(null,{status:405})
    const body=await request.json<{password:string;stored?:string;vaultId:string}>()
    if(typeof body.password!=='string'||!body.password.length||body.password.length>128||!/^[a-f0-9]{32}$/.test(body.vaultId)) {
      return new Response(null,{status:400})
    }
    const pepper=await this.state.storage.get<string>('pepper')
    if(!pepper) return new Response(null,{status:503})
    if(path==='/hash') return Response.json({hash:await passwordHash(body.password,pepper,undefined,body.vaultId)})
    const stored=body.stored??dummyHash.replace('argon2id$1$',`argon2id$2$${body.vaultId}$`)
    return Response.json({match:await verifyPassword(body.password,pepper,stored)})
  }
}

function vault(c:Ctx,vaultId:string) {
  const binding=c.env.AUTH_VAULT
  if(!binding||!/^[a-f0-9]{32}$/.test(vaultId)) return fail(503,'Kho bí mật xác thực chưa khả dụng.')
  return binding.get(binding.idFromName(vaultId))
}

export async function initializeVault(c:Ctx,vaultId:string,pepper:string) {
  const response=await vault(c,vaultId).fetch('https://credential-vault.internal/key',{method:'PUT',body:pepper})
  if(!response.ok) return fail(503,'Chưa lưu được khóa xác thực. Anh có thể thử lại cùng mã kích hoạt.')
}

const currentVaultId=async(c:Ctx)=>(await one<{value:string}>(c,
  "SELECT value FROM system_settings WHERE key='auth_vault_id'"
))?.value

function legacyPepper(c:Ctx) {
  const pepper=c.env.AUTH_PEPPER
  if(!pepper||pepper.length<32) return fail(503,'Tài khoản cũ cần khóa AUTH_PEPPER của bản cài đặt trước.')
  return pepper
}

async function vaultOperation<T>(c:Ctx,vaultId:string,operation:'hash'|'verify',password:string,stored?:string) {
  const response=await vault(c,vaultId).fetch('https://credential-vault.internal/'+operation,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,stored,vaultId})
  })
  if(!response.ok) return fail(503,'Dịch vụ xác thực của hệ thống chưa khả dụng.')
  return response.json<T>()
}

export async function matchesPassword(c:Ctx,password:string,stored?:string) {
  const vaultId=stored?passwordVaultId(stored):await currentVaultId(c)
  if(vaultId) return (await vaultOperation<{match:boolean}>(c,vaultId,'verify',password,stored)).match
  return verifyPassword(password,stored?legacyPepper(c):'0'.repeat(32),stored??dummyHash)
}

export async function hashAccountPassword(c:Ctx,password:string,stored?:string) {
  const vaultId=stored?passwordVaultId(stored):await currentVaultId(c)
  if(vaultId) return (await vaultOperation<{hash:string}>(c,vaultId,'hash',password)).hash
  return passwordHash(password,legacyPepper(c))
}
