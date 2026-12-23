import {createCipheriv,randomBytes} from 'node:crypto'
import {writeFile} from 'node:fs/promises'
import {isAbsolute,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {passwordHash} from '../shared/credentials.mjs'

const privatePath=process.argv[2]
if(!privatePath) throw new Error('Cần đường dẫn JSON riêng để nhận mã kích hoạt và tài khoản.')
const privateFile=resolve(privatePath)
const fromProject=relative(fileURLToPath(new URL('../',import.meta.url)),privateFile)
if(!isAbsolute(fromProject)&&!fromProject.startsWith('..'+sep)) throw new Error('Đặt file tài khoản bên ngoài thư mục mã nguồn.')
const activationKey=randomBytes(32)
const vaultId=randomBytes(16).toString('hex')
const pepper=randomBytes(48).toString('base64url')
const identities=[
  {username:'hien',name:'Quản trị hệ thống',role:'ADMIN'},
  ...Array.from({length:10},(_,index)=>{
    const number=String(index+1).padStart(2,'0')
    return {username:'user'+number,name:'Nhân viên '+number,role:'USER'}
  })
]
const accounts=identities.map(account=>({...account,password:'Qa3-'+randomBytes(16).toString('base64url')}))
const seed=[]
for(const {password,...account} of accounts) {
  seed.push({...account,hash:await passwordHash(password,pepper,undefined,vaultId)})
}
const iv=randomBytes(12)
const cipher=createCipheriv('aes-256-gcm',activationKey,iv)
cipher.setAAD(Buffer.from('procurement-management/setup-v1'))
const ciphertext=Buffer.concat([cipher.update(JSON.stringify({vaultId,pepper,accounts:seed})),cipher.final(),cipher.getAuthTag()])
const envelope={iv:iv.toString('base64url'),payload:ciphertext.toString('base64url')}
await writeFile(privateFile,JSON.stringify({code:activationKey.toString('base64url'),accounts}),{flag:'wx',mode:0o600})
await writeFile(new URL('../backend/setup-envelope.json',import.meta.url),JSON.stringify(envelope,null,2)+'\n')
console.log('Đã tạo bộ kích hoạt gồm 1 ADMIN và 10 USER.')
