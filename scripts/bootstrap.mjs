import {readFile, mkdtemp, writeFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {randomBytes, randomUUID} from 'node:crypto'
import {passwordHash} from '../shared/credentials.mjs'

const remote = process.argv.includes('--remote')
const persistIndex=process.argv.indexOf('--persist-to')
const persist=persistIndex<0?[]:['--persist-to',process.argv[persistIndex+1]]
let pepper = process.env.AUTH_PEPPER
if (!pepper && !remote) {
  try { pepper=(await readFile('.dev.vars','utf8')).match(/^AUTH_PEPPER\s*=\s*["']?([^"'\r\n]+)/m)?.[1].trim() } catch {}
}
const temporary = randomBytes(15).toString('base64url')+'Aa9'
const password = process.env.BOOTSTRAP_PASSWORD || temporary
if (remote && (password.length<16 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password))) {
  throw new Error('D1 từ xa cần mật khẩu khởi tạo riêng, tối thiểu 16 ký tự, có chữ hoa, chữ thường và số.')
}
const hash = await passwordHash(password, pepper)
const id = randomUUID()
const folder = await mkdtemp(join(tmpdir(),'procurement-bootstrap-'))
try {
  const path = join(folder,'bootstrap.sql')
  await writeFile(path, `
INSERT INTO users(id,username,name,role,password_hash)
SELECT '${id}','hien','Quản trị hệ thống','ADMIN','${hash}'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='ADMIN')
ON CONFLICT(username) DO NOTHING;
INSERT INTO audit_logs(id,actor_id,event,entity,entity_id)
SELECT '${randomUUID()}','${id}','BOOTSTRAP','user','${id}'
WHERE EXISTS (SELECT 1 FROM users WHERE id='${id}');
`, {mode:0o600})
  const wrangler=join('node_modules','wrangler','bin','wrangler.js')
  const result = spawnSync(process.execPath, [wrangler,'d1','execute','DB',remote?'--remote':'--local','--file',path,...persist], {stdio:'inherit'})
  if(result.status!==0) process.exitCode=1
  else {
    const status=spawnSync(process.execPath,[wrangler,'d1','execute','DB',remote?'--remote':'--local','--command',`SELECT id FROM users WHERE id='${id}'`,'--json',...persist],{encoding:'utf8'})
    if(status.status!==0) { process.exitCode=1; console.error('Chưa xác nhận được trạng thái tài khoản. Kiểm tra D1 trước khi chạy lại.') }
    else if(status.stdout.includes(id)) {
      console.log('Admin đã tạo: hien. Đổi mật khẩu ở lần đăng nhập đầu.')
      if(!process.env.BOOTSTRAP_PASSWORD) console.log('Mật khẩu tạm thời, chỉ hiển thị tại đây: '+temporary)
    } else console.log('Đã có Admin hoặc username hien. Tài khoản hiện có được giữ nguyên.')
  }
} finally {
  await rm(folder,{recursive:true,force:true})
}
