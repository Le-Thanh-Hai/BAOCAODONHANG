import {mkdtemp,rm,mkdir,writeFile,access} from 'node:fs/promises'
import {spawn,spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {randomBytes} from 'node:crypto'
const workspace=process.cwd()
const tmp=await mkdtemp(join(tmpdir(),'procurement-tests-'))
const state=join(tmp,'state')
const wrangler=resolve('node_modules/wrangler/bin/wrangler.js')
const origin='http://localhost:'+String(process.env.TEST_PORT||8787)
const secrets=join(tmp,'test.env')
const pepper=randomBytes(36).toString('base64url')
const password=randomBytes(16).toString('base64url')+'Qa3'
const newPass=randomBytes(16).toString('base64url')+'Qb9'
const env={...process.env,AUTH_PEPPER:pepper,BOOTSTRAP_PASSWORD:password,TEST_ADMIN_PASSWORD:password,TEST_NEW_PASSWORD:newPass,TEST_ORIGIN:origin,TEST_OUTPUT:process.env.TEST_OUTPUT?resolve(process.env.TEST_OUTPUT):''}
delete env.APP_ORIGIN
let child
const run=(args,extra={})=>{
  const res=spawnSync(process.execPath,args,{cwd:workspace,env,stdio:'inherit',...extra})
  if(res.status!==0) throw new Error('Lệnh kiểm thử thất bại: '+args.join(' '))
}
try {
  await access('dist/index.html')
  await mkdir(state)
  await writeFile(secrets,'AUTH_PEPPER='+pepper+'\nAPP_ORIGIN='+origin+'\n',{mode:0o600})
  run([wrangler,'d1','migrations','apply','DB','--local','--persist-to',state])
  run(['scripts/bootstrap.mjs','--persist-to',state])
  await start()
  run(['--test','--test-concurrency=1','tests/system.test.mjs'])
  await stop()
  await start()
  const relogin=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username:'hien',password:newPass})})
  if(!relogin.ok) throw new Error('Đăng nhập sau khởi động lại thất bại.')
  const cookie=relogin.headers.get('set-cookie').split(';')[0]
  const persisted=await fetch(origin+'/api/weekly?year=2026&week=35',{headers:{Cookie:cookie}})
  if(!persisted.ok||!(await persisted.json()).items.length) throw new Error('Dữ liệu tuần chưa được xác nhận sau khởi động lại.')
  console.log('D1: báo cáo tuần còn nguyên sau khi khởi động lại Wrangler.')
  if(process.env.TEST_BROWSER==='1') {
    const ui=spawnSync('python',['tests/browser_check.py'],{cwd:workspace,env,stdio:'inherit',timeout:300000})
    if(ui.status!==0) throw new Error('Kiểm thử trình duyệt thất bại.')
  }
} finally {
  await stop()
  await rm(tmp,{recursive:true,force:true})
}

async function start() {
  child=spawn(process.execPath,[wrangler,'dev','--inspector-port','0','--ip','127.0.0.1','--port',new URL(origin).port,'--persist-to',state,'--env-file',secrets],{cwd:workspace,env,stdio:'inherit'})
  for (let i=0;i<80;i++) {
    try {if((await fetch(origin+'/api/auth/me')).status===401) return} catch {}
    if(child.exitCode!==null) break
    await new Promise(r=>setTimeout(r,350))
  }
  throw new Error('Local Worker không khởi động.')
}
async function stop() {
  if(!child||child.exitCode!==null) return
  const exited=new Promise(resolve=>child.once('exit',resolve))
  child.kill('SIGTERM')
  await Promise.race([exited,new Promise(r=>setTimeout(r,2500))])
}
