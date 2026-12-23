import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import {PDFDocument} from 'pdf-lib'

const origin=process.env.TEST_ORIGIN||'http://localhost:8787'
const adminPassword=process.env.TEST_ADMIN_PASSWORD
const basePassword=process.env.TEST_NEW_PASSWORD
const r2Enabled=process.env.TEST_R2==='1'
assert(adminPassword&&basePassword,'Cần TEST_ADMIN_PASSWORD và TEST_NEW_PASSWORD trên D1 kiểm thử mới.')
let admin='',member='',inactive='',part='',ct='',weeklyFileId='',partRevision=1
const prefix=randomUUID().slice(0,7)
async function http(path,params={}) {
  const {method='GET',token='',fields,raw,headers={}}=params
  return fetch(origin+'/api'+path,{method,headers:{Origin:origin,...(token?{Cookie:token}:{}),...(fields?{'Content-Type':'application/json'}:{}),...headers},body:fields?JSON.stringify(fields):raw})
}
async function expect(path,status,params={}) {
  const response=await http(path,params)
  const content=response.headers.get('content-type')||''
  const value=content.includes('json')?await response.json():new Uint8Array(await response.arrayBuffer())
  assert.equal(response.status,status,JSON.stringify(value).slice(0,600))
  return {response,value}
}
const mutate=(path,status,token,fields={},method='POST')=>expect(path,status,{method,token,fields})
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0]||''
test('Đăng nhập, đổi bắt buộc, phiên cũ, CSRF và tài khoản quản trị',async()=>{
  await expect('/orders',401)
  await mutate('/auth/login',401,'',{username:'hien',password:'WrongPassword001'})
  const login=await mutate('/auth/login',200,'',{username:'hien',password:adminPassword})
  admin=cookie(login.response)
  assert.match(login.response.headers.get('set-cookie'),/Secure/i)
  assert.match(login.response.headers.get('set-cookie'),/HttpOnly/i)
  assert.match(login.response.headers.get('set-cookie'),/SameSite=Lax/i)
  await expect('/orders',403,{token:admin})
  await mutate('/auth/password',400,admin,{current:adminPassword,password:'weak'})
  const rotated=await mutate('/auth/password',200,admin,{current:adminPassword,password:basePassword})
  await expect('/auth/me',401,{token:admin})
  admin=cookie(rotated.response)
  const me=(await expect('/auth/me',200,{token:admin})).value
  assert.equal(me.role,'ADMIN')
  await expect('/orders',403,{method:'POST',token:admin,fields:{title:'CSRF'},headers:{Origin:'https://example.org'}})
  await mutate('/members/'+me.id,409,admin,{username:'hien',name:me.name,role:'USER',active:1},'PUT')
})
test('Tài khoản riêng, phân quyền đơn hàng, tìm kiếm và chống ghi đè',async()=>{
  const username='qc-'+prefix
  const result=(await mutate('/members',201,admin,{username,name:'Nguyễn Kiểm Thử',role:'USER'})).value
  const unavailable=(await mutate('/members',201,admin,{username:'hold-'+prefix,name:'Chủ sở hữu khóa',role:'USER',active:0})).value
  inactive=unavailable.id
  const login=await mutate('/auth/login',200,'',{username,password:result.temporary_password})
  await expect('/audit',403,{token:cookie(login.response)})
  const rotated=await mutate('/auth/password',200,cookie(login.response),{current:result.temporary_password,password:basePassword+'7'})
  member=cookie(rotated.response)
  await expect('/members',403,{token:member})
  await mutate('/orders',403,member,{title:'Xâm phạm phạm vi phân công',owner_id:inactive})
  const own=(await mutate('/orders',201,member,{title:'Cung cấp vật tư kiểm thử',tech_code:'KT001',request_no:'000004',order_no:'QL-'+prefix,plan_type:'type-kh',stage_id:1})).value
  part=own.id
  const hidden=(await mutate('/orders',201,admin,{title:'Đơn quản trị',order_no:'ADMIN-'+prefix,plan_type:'type-ps',stage_id:2})).value
  await expect('/orders/'+hidden.id,404,{token:member})
  const ownList=(await expect('/orders?q='+prefix,200,{token:member})).value
  assert.equal(ownList.total,1)
  const rec=(await expect('/orders/'+part,200,{token:member})).value.part
  await mutate('/orders/'+part,200,member,{...rec,title:'Cung cấp vật tư thử nghiệm'},'PUT')
  await mutate('/orders/'+part,409,member,{...rec,title:'Chỉnh trên bản cũ'},'PUT')
  partRevision=rec.revision+1
})
test('Theo dõi giai đoạn và báo cáo tuần nhiều phiên bản, so sánh và PDF',async()=>{
  await mutate('/orders/'+part+'/stage',400,member,{stage_id:5,revision:partRevision})
  await mutate('/orders/'+part+'/stage',200,member,{stage_id:5,revision:partRevision,confirm:true,start_on:'2026-08-17',description:'Bắt đầu theo dõi giao hàng'})
  await mutate('/orders/'+part+'/weekly',201,member,{year:2026,week:34,progress:'Đang thương thảo'})
  await mutate('/orders/'+part+'/weekly',201,member,{year:2026,week:35,progress:'Đang theo dõi thực hiện'})
  const second=await mutate('/orders/'+part+'/weekly',201,member,{year:2026,week:35,progress:'Đã nhận vật tư đợt 1',obstacles:'Vướng lịch nhà thầu'})
  weeklyFileId=second.value.id
  const combined=(await expect('/weekly?year=2026&week=35&compare_year=2026&compare_week=34',200,{token:member})).value
  assert.equal(combined.items[0].revision,2)
  assert.equal(combined.previous[0].progress,'Đang thương thảo')
  const history=(await expect('/orders/'+part,200,{token:member})).value.history
  assert.equal(history.length,3)
  const pdf=(await expect('/export/weekly/pdf?year=2026&week=35',200,{token:member})).value
  assert((await PDFDocument.load(pdf)).getPageCount()>0)
  if(process.env.TEST_OUTPUT) {
    await mkdir(process.env.TEST_OUTPUT,{recursive:true})
    await writeFile(process.env.TEST_OUTPUT+'/bao-cao-kiem-thu.pdf',pdf)
  }
})
test('Hợp đồng, hai đợt giao, lọc và cảnh báo Dashboard',async()=>{
  const s=(await mutate('/directory/suppliers',201,admin,{code:'NCC-'+prefix,name:'Nhà cung cấp thử nghiệm',active:1})).value
  ct=(await mutate('/orders/'+part+'/contracts',201,member,{number:'HĐ-'+prefix,supplier_id:s.id,signed_on:'2026-08-05',value_vnd:12500000,expected_on:'2026-08-31',acceptance:'PENDING',payment:'PENDING'})).value.id
  await mutate('/orders/'+part+'/contracts/'+ct+'/deliveries',201,member,{installment:1,expected_on:'2026-08-22',delivered_on:'2026-08-20'})
  await mutate('/orders/'+part+'/contracts/'+ct+'/deliveries',201,member,{installment:2,expected_on:'2026-08-27'})
  const data=(await expect('/orders/'+part,200,{token:member})).value
  assert.equal(data.deliveries.length,2)
  const report=(await expect('/contracts?supplier='+s.id,200,{token:member})).value
  assert.equal(report[0].value_vnd,12500000)
  assert.equal(report[0].open_installments,1)
  const dash=(await expect('/dashboard?year=2026',200,{token:member})).value
  assert.equal(dash.count,1)
  assert.equal(dash.alerts[0].kind,'overdue')
  assert.equal(dash.monthly[0].value,12500000)
})
test('Tệp đính kèm theo cấu hình R2 và quyền truy cập',async()=>{
  const file=await PDFDocument.create();file.addPage()
  const bytes=await file.save()
  const path='/orders/'+part+'/attachments'
  if(!r2Enabled) {
    const response=await expect(path,503,{method:'POST',token:member,raw:bytes,headers:{'X-File-Name':'test.pdf'}})
    assert.match(response.value.error,/R2/)
    await expect('/settings/logo',503,{method:'PUT',token:admin,raw:bytes})
    assert.deepEqual((await expect('/orders/'+part,200,{token:member})).value.attachments,[])
    return
  }
  await expect(path,415,{method:'POST',token:member,raw:new Uint8Array([1,2,3]),headers:{'X-File-Name':'test.pdf'}})
  const uploaded=(await expect(path+'?weekly='+weeklyFileId,201,{method:'POST',token:member,raw:bytes,headers:{'X-File-Name':encodeURIComponent('Báo cáo.pdf')}})).value
  const downloaded=(await expect(path+'/'+uploaded.id,200,{token:member})).value
  assert.deepEqual(bytes,downloaded)
  await expect(path+'/'+uploaded.id,200,{token:admin})
  await expect(path+'/'+uploaded.id,200,{method:'DELETE',token:member})
  await expect(path+'/'+uploaded.id,404,{token:member})
})
test('XLSX mẫu, xem trước có lỗi và trùng, nhập từng phần, Excel theo quyền',async()=>{
  const data=(await expect('/export/order-template/xlsx',200,{token:member})).value
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(data)
  assert.equal(book.worksheets[0].getCell('B1').value,'Mã KT')
  assert.equal(book.worksheets[0].views[0].state,'frozen')
  assert(book.worksheets[0].autoFilter)
  const b={order_no:'EX-'+prefix,title:'Đơn nhập trên Excel',owner:'Nguyễn Kiểm Thử',stage_id:1,plan:'PS'}
  const p=(await mutate('/import/preview',200,member,{kind:'orders',mode:'skip',rows:[b,b,{order_no:'bad',stage_id:11}]})).value
  assert.equal(p.valid,1);assert.equal(p.errors,1)
  const done=(await mutate('/import/'+p.id+'/commit',200,member,{cursor:0})).value
  assert.equal(done.done,true)
  const again=(await mutate('/import/'+p.id+'/commit',200,member,{cursor:0})).value
  assert.equal(again.cursor,1)
  const xlsx=(await expect('/export/orders/xlsx?q='+prefix,200,{token:member})).value
  await book.xlsx.load(xlsx)
  const codes=[]
  book.worksheets[0].eachRow((row,index)=>{if(index>1)codes.push(row.getCell('F').value)})
  assert(codes.includes(b.order_no))
  assert(!codes.includes('ADMIN-'+prefix))
})
test('Outlook chưa cấu hình, audit, backup, mềm và bảo tồn lịch sử',async()=>{
  assert.equal((await expect('/outlook',200,{token:admin})).value.configured,false)
  await mutate('/outlook/connect',503,admin)
  if(r2Enabled) {
    const backup=(await mutate('/backup',201,admin)).value
    await expect('/backup/'+backup.id,200,{token:admin})
    await expect('/backup/'+backup.id,403,{token:member})
  } else {
    const response=await mutate('/backup',503,admin)
    assert.match(response.value.error,/R2/)
    assert.deepEqual((await expect('/backup',200,{token:admin})).value,[])
  }
  const logs=(await expect('/audit?event=STAGE',200,{token:admin})).value
  assert(logs.some(x=>x.entity_id===part))
  await expect('/orders/'+part+'?revision='+String(partRevision+1),200,{method:'DELETE',token:member})
  await expect('/orders/'+part,404,{token:member})
  const keep=(await expect('/weekly?year=2026&week=35',200,{token:member})).value
  assert.equal(keep.items[0].progress,'Đã nhận vật tư đợt 1')
})
