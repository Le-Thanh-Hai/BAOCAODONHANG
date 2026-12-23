import {Hono} from 'hono'
import {zipSync,strToU8} from 'fflate'
import {PDFDocument,rgb,type PDFFont} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import {MEMBER_COLUMNS,ORDER_COLUMNS,stageName} from '../shared/model'
import {type Bindings,type Ctx,type RecordData,admin,attachmentName,audit,choice,fail,rows,str} from './core'
import {selectUsers} from './directory'
import {contractRows,currentRows,weeklyRows} from './reports'

type Cell=string|number|null|undefined
type Column=readonly [string,string]
type Sheet={name:string;columns:readonly Column[];rows:RecordData[]}
const weeklyColumns=[
  ['tech_code','Mã KT'],['request_no','Số YCMS/DV'],['owner','Người thực hiện'],['plan','KH/PS'],
  ['order_no','Số ĐH thực hiện'],['title','Tên ĐH thực hiện'],['part_no','Số phần'],['part_name','Tên phần'],
  ['stage','Giai đoạn thực tế'],['progress','Tình hình thực hiện đơn hàng chi tiết'],['contract_number','Số HĐ'],
  ['signed_on','Ngày ký HĐ'],['delivery_terms','Thời gian giao hàng theo HĐ'],['obstacles','Vướng mắc'],
  ['delay_reason','Nguyên nhân chậm'],['action_plan','Kế hoạch xử lý'],['expected_on','Dự kiến hoàn thành'],
  ['revision','Phiên bản'],['editor','Người cập nhật'],['created_at','Lúc cập nhật']
] as const
const contractColumns=[
  ['order_no','Số ĐH'],['title','Tên ĐH'],['owner','Người thực hiện'],['number','Số HĐ'],['signed_on','Ngày ký HĐ'],
  ['supplier','Nhà cung cấp'],['value_vnd','Giá trị VNĐ'],['delivery_terms','Điều khoản giao hàng'],['expected_on','Dự kiến giao'],
  ['delivered_on','Đã giao'],['installments','Số đợt'],['open_installments','Đợt chưa giao'],['acceptance','Nghiệm thu'],['payment','Thanh toán']
] as const
const supplierColumns=[['code','Mã NCC'],['name','Tên NCC'],['country','Quốc gia'],['contact','Người liên hệ'],['email','Email'],
  ['phone','Điện thoại'],['address','Địa chỉ'],['service_group','Nhóm vật tư/dịch vụ'],['active','Hoạt động'],['note','Ghi chú']] as const
export const exportsRoutes=new Hono<Bindings>()
export async function reportSheets(c:Ctx,kind:string,input:RecordData):Promise<Sheet[]> {
  const help=(message:string):Sheet=>({name:'Hướng dẫn',columns:[['note','HƯỚNG DẪN']],rows:[{note:message}]})
  if(kind==='order-template') return [
    {name:'Đơn hàng',columns:ORDER_COLUMNS,rows:[]},
    help('Dùng dòng tiêu đề hiện có. Giữ mã dưới dạng văn bản. Tạo mới để trống ID. Cập nhật bằng ID xuất từ hệ thống. Giai đoạn nhập 1–7 hoặc 10. Ngày ISO YYYY-MM-DD. Chọn đúng username hoặc họ tên đã duyệt. KH/PS mặc định là KH. Đính kèm nhiều hợp đồng tại màn hình chi tiết.')
  ]
  if(kind==='member-template') {
    admin(c)
    return [{name:'Thành viên',columns:MEMBER_COLUMNS,rows:[]},help('Vai trò Excel là USER. Hoạt động và Quyền gửi Outlook dùng 1 hoặc 0. Tạo mới để trống ID. Phòng/Ban phải có trong danh mục. Mật khẩu tạm thời cấp riêng ở màn hình xác nhận.') ]
  }
  if(kind==='members') {
    admin(c)
    return [{name:'Thành viên',columns:[...MEMBER_COLUMNS,['created_at','Ngày tạo'],['last_login_at','Lần đăng nhập cuối']],rows:await rows(c,selectUsers+' WHERE u.deleted_at IS NULL ORDER BY u.name')}]
  }
  if(kind==='suppliers') {
    const q=str(input.q,120)
    return [{name:'Nhà cung cấp',columns:supplierColumns,rows:await rows(c,'SELECT * FROM suppliers WHERE (? IS NULL OR instr(lower(name),lower(?))>0 OR instr(lower(code),lower(?))>0) '+(c.get('actor').role==='ADMIN'?'':'AND active=1')+' ORDER BY name LIMIT 3000',q,q,q)}]
  }
  if(kind==='weekly') {
    const items=await weeklyRows(c,input)
    return [{name:'Báo cáo tuần',columns:weeklyColumns,rows:items.map(x=>({...x,stage:stageName(x.stage_id)}))}]
  }
  if(kind==='contracts') return [{name:'Hợp đồng',columns:contractColumns,rows:await contractRows(c,input)}]
  const entries=await currentRows(c,kind==='overdue'?{...input,overdue:true}:input)
  const contractEntries=await contractRows(c,kind==='overdue'?{...input,overdue:true}:input)
  const oneByPart=new Map<string,RecordData>()
  for(const entry of contractEntries) if(!oneByPart.has(String(entry.part_id))) oneByPart.set(String(entry.part_id),entry)
  const mapped=entries.map(entry=>{
    const ct=oneByPart.get(String(entry.id))
    return {...entry,contract_number:entry.contract_numbers,signed_on:ct?.signed_on,delivery_terms:ct?.delivery_terms,
      supplier_code:ct?.supplier_code,value_vnd:ct?.value_vnd,expected_on:ct?.expected_on,delivered_on:ct?.delivered_on,
      acceptance:ct?.acceptance,payment:ct?.payment}
  })
  return [{name:kind==='overdue'?'Quá hạn':'Đơn hàng',columns:ORDER_COLUMNS,rows:mapped},{name:'Hợp đồng',columns:contractColumns,rows:contractEntries}]
}

const esc=(value:unknown)=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!))
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const BASE='http://schemas.openxmlformats.org'
const MAIN=BASE+'/spreadsheetml/2006/main',DOCREL=BASE+'/officeDocument/2006/relationships',REL=BASE+'/package/2006/relationships'
function letter(idx:number):string {
  return idx<26?String.fromCharCode(65+idx):letter(Math.floor(idx/26)-1)+letter(idx%26)
}
function cell(address:string,value:Cell,style:number) {
  if(typeof value==='number' && Number.isFinite(value)) return '<c r="'+address+'" s="'+style+'"><v>'+value+'</v></c>'
  if(style!==1&&typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))) return '<c r="'+address+'" s="2"><v>'+(Date.parse(value)/86400000+25569)+'</v></c>'
  return '<c r="'+address+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>'
}
export function workbook(sheets:Sheet[]) {
  const entries:Record<string,Uint8Array>={}
  const put=(name:string,xml:string)=>{entries[name]=strToU8(XML+xml)}
  const override=sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')
  put('[Content_Types].xml','<Types xmlns="'+BASE+'/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+override+'</Types>')
  put('_rels/.rels','<Relationships xmlns="'+REL+'"><Relationship Id="r1" Type="'+DOCREL+'/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  put('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+REL+'">'+sheets.map((_,i)=>'<Relationship Id="r'+(i+1)+'" Type="'+DOCREL+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="style" Type="'+DOCREL+'/styles" Target="styles.xml"/></Relationships>')
  put('xl/workbook.xml','<workbook xmlns="'+MAIN+'" xmlns:r="'+DOCREL+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+esc(s.name)+'" sheetId="'+(i+1)+'" r:id="r'+(i+1)+'"/>').join('')+'</sheets></workbook>')
  put('xl/styles.xml','<styleSheet xmlns="'+MAIN+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B365F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  sheets.forEach((sheet,i)=>{
    const width=sheet.columns.map(([key,name],j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+(/title|progress|note|terms|part_name|plan$|obstacles|reason/.test(key)?44:Math.max(15,Math.min(29,name.length+4)))+'" customWidth="1"/>').join('')
    const heading='<row r="1">'+sheet.columns.map(([,name],j)=>cell(letter(j)+'1',name,1)).join('')+'</row>'
    const data=sheet.rows.map((row,j)=>'<row r="'+(j+2)+'">'+sheet.columns.map(([key],k)=>cell(letter(k)+(j+2),row[key] as Cell,0)).join('')+'</row>').join('')
    put('xl/worksheets/sheet'+(i+1)+'.xml','<worksheet xmlns="'+MAIN+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+width+'</cols><sheetData>'+heading+data+'</sheetData><autoFilter ref="A1:'+letter(sheet.columns.length-1)+(sheet.rows.length+1)+'"/></worksheet>')
  })
  return zipSync(entries,{level:5})
}
function wrap(font:PDFFont,chars:Set<number>,value:unknown,width:number,size:number) {
  const clean=Array.from(String(value??'—').normalize('NFC'),ch=>chars.has(ch.codePointAt(0)!)?ch:ch==='\n'?' ':'?').join('')
  const lines:string[]=[]
  let line=''
  for(const word of clean.split(/\s+/)) {
    const candidate=line?line+' '+word:word
    if(font.widthOfTextAtSize(candidate,size)<=width) {line=candidate;continue}
    if(line) lines.push(line)
    line=''
    for(const ch of word) {
      if(font.widthOfTextAtSize(line+ch,size)>width) {lines.push(line);line=''}
      line+=ch
    }
  }
  if(line||!lines.length) lines.push(line)
  return lines
}
export async function pdfReport(c:Ctx,sheet:Sheet,title:string) {
  if(sheet.rows.length>600) return fail(400,'PDF tối đa 600 dòng. Lọc thêm hoặc xuất Excel.')
  const fontResponse=await c.env.ASSETS.fetch(new Request(new URL('/noto-vi.ttf',c.req.url)))
  if(!fontResponse.ok) return fail(503,'Tệp font PDF chưa có trong bản triển khai.')
  const doc=await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font=await doc.embedFont(await fontResponse.arrayBuffer(),{subset:true})
  const chars=new Set(font.getCharacterSet())
  const isWeekly=sheet.name==='Báo cáo tuần'
  const width=isWeekly?1190:842,height=isWeekly?842:595
  const cols=isWeekly?
    [['tech_code','Mã KT',49],['request_no','Số YCMS/DV',67],['owner','Người thực hiện',94],['plan','KH/PS',32],
      ['order_no','Số ĐH',82],['title','Tên ĐH thực hiện',156],['part_no','Số phần',57],['part_name','Tên phần',79],
      ['stage','Giai đoạn',75],['progress','Tiến độ và xử lý',160],['contract_number','Số HĐ',100],
      ['signed_on','Ngày ký HĐ',67],['delivery_terms','Thời gian giao / DV',114]] as const:
    sheet.name==='Hợp đồng'?
    [['order_no','Số ĐH',95],['number','Số hợp đồng',170],['title','Tên ĐH',230],['signed_on','Ngày ký',92],['value_vnd','Giá trị VNĐ',95],['expected_on','Dự kiến giao',102]] as const:
    [['order_no','Số ĐH',95],['owner','Người thực hiện',123],['title','Tên đơn hàng',233],['tech_code','Mã KT',85],['stage_id','Giai đoạn',122],['contract_number','Số HĐ',126]] as const
  const blue=rgb(.04,.19,.35),ink=rgb(.11,.19,.29),faint=rgb(.91,.94,.97)
  let page=doc.addPage([width,height]),y=0,index=0
  const header=()=>{
    page.drawText('NHÀ MÁY HÓA CHẤT  /  QUẢN LÝ MUA SẮM',{x:29,y:height-36,size:9,font,color:blue})
    page.drawText(title,{x:29,y:height-61,size:16,font,color:blue})
    page.drawRectangle({x:29,y:height-101,width:width-58,height:25,color:blue})
    let left=35
    for(const [,label,w] of cols) {page.drawText(label,{x:left,y:height-92,size:isWeekly?8:9,font,color:rgb(1,1,1)});left+=w}
    y=height-101
  }
  header()
  for(const item of sheet.rows) {
    const cells=cols.map(([key,,w])=>{
      const data=key==='progress'?[item.progress,item.obstacles&&'Vướng mắc: '+item.obstacles,item.delay_reason&&'Nguyên nhân: '+item.delay_reason,item.action_plan&&'Xử lý: '+item.action_plan,item.expected_on&&'Dự kiến: '+item.expected_on].filter(Boolean).join(' · '):
        key==='stage_id'?stageName(item[key]):item[key]
      return wrap(font,chars,data,w-12,8.5)
    })
    const lines=Math.max(...cells.map(x=>x.length))
    for(let start=0;start<lines;) {
      if(start===0&&y-36<Math.min(lines,8)*12+9 || y<65) {page=doc.addPage([width,height]);header()}
      const take=Math.min(lines-start,Math.floor((y-36-9)/12))
      const size=take*12+9
      if(index%2===0) page.drawRectangle({x:29,y:y-size,width:width-58,height:size,color:faint})
      let left=35
      cells.forEach((texts,j)=>{texts.slice(start,start+take).forEach((line,k)=>page.drawText(line,{x:left,y:y-13-k*12,font,size:8.5,color:ink}));left+=cols[j][2]})
      y-=size
      start+=take
    }
    index++
  }
  if(!sheet.rows.length) page.drawText('Không có dữ liệu phù hợp bộ lọc.',{x:35,y:height-127,size:11,font,color:ink})
  const pages=doc.getPages()
  pages.forEach((item,i)=>item.drawText('Trang '+(i+1)+' / '+pages.length,{x:width-91,y:21,size:8,font,color:ink}))
  return doc.save()
}
export const MIME_XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const reportTitle=(kind:string,input:RecordData)=>kind==='weekly'?'BÁO CÁO TUẦN '+String(input.week??'')+' / '+String(input.year??''):
  kind==='contracts'?'BÁO CÁO HỢP ĐỒNG VÀ GIAO HÀNG':kind==='overdue'?'ĐƠN HÀNG QUÁ HẠN':'BÁO CÁO TỔNG HỢP ĐƠN HÀNG'

exportsRoutes.get('/export/:kind/:format',async c=>{
  const kind=choice(c.req.param('kind'),['orders','weekly','contracts','overdue','members','suppliers','order-template','member-template'] as const)
  const format=choice(c.req.param('format'),['xlsx','pdf'] as const),input=c.req.query()
  if(format==='pdf'&&!['orders','weekly','contracts','overdue'].includes(kind)) return fail(400,'Chức năng này hỗ trợ xuất Excel.')
  const sheets=await reportSheets(c,kind,input)
  const bytes=format==='xlsx'?workbook(sheets):await pdfReport(c,sheets[0],reportTitle(kind,input))
  await audit(c,'EXPORT',kind,null,null,{format,rows:sheets[0].rows.length}).run()
  return new Response(Uint8Array.from(bytes).buffer,{headers:{'Content-Type':format==='xlsx'?MIME_XLSX:'application/pdf','Content-Disposition':attachmentName('mua-sam-'+kind+'.'+format)}})
})
