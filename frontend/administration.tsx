import {useState,type FormEvent} from 'react'
import {CloudDownload,Download as DownloadIcon,FileSpreadsheet,FileUp,KeyRound,LockKeyhole,Mail,Plus,Pencil,Trash2} from 'lucide-react'
import {CATALOGS,MEMBER_COLUMNS,ORDER_COLUMNS} from '../shared/model'
import {type FieldDef,type Filters,type Options,type Person,type Row,Download,Editor,Empty,ErrorLine,Fields,Header,Load,Modal,Table,api,choices,err,fmt,formatDateTime,params,send,useLoad} from './ui'
import {guide} from './guide'

const field=(key:string,label:string,other:Partial<FieldDef>={}):FieldDef=>({key,label,...other})
const park:[string,string][]=[['1','Hoạt động'],['0','Đã khóa']]
const yn:[string,string][]=[['0','Không'],['1','Có']]
type Edit={title:string;initial:Row;fields:FieldDef[];path:string;method?:string}

export function Suppliers({actor}:{actor:Person}) {
  const [q,setQ]=useState(''),[version,refresh]=useState(0),[edit,setEdit]=useState<Edit|null>(null),[detail,setDetail]=useState<Row|null>(null)
  const {data,error,loading}=useLoad<Row[]>('/suppliers?'+params({q}),version)
  const contracts=useLoad<Row[]>(detail?'/suppliers/'+detail.id+'/contracts':'')
  const fields=[field('code','Mã nhà cung cấp',{required:true}),field('name','Tên nhà cung cấp',{required:true}),field('country','Quốc gia'),
    field('contact','Người liên hệ'),field('email','Email',{kind:'email'}),field('phone','Điện thoại'),field('address','Địa chỉ',{wide:true}),
    field('service_group','Nhóm vật tư/dịch vụ'),field('active','Trạng thái',{choices:park,required:true}),field('note','Ghi chú',{kind:'textarea',wide:true})]
  const open=(x?:Row)=>setEdit({title:x?'Sửa nhà cung cấp':'Thêm nhà cung cấp',initial:x||{active:1},fields,path:'/directory/suppliers'+(x?'/'+x.id:''),method:x?'PUT':'POST'})
  return <>
    <Header title="Nhà cung cấp" description="Tra cứu danh bạ và hợp đồng theo nhà cung cấp." actions={<><Download kind="suppliers" filters={{q}}/>
      {actor.role==='ADMIN'&&<button className="btn primary" onClick={()=>open()}><Plus size={16}/> Thêm nhà cung cấp</button>}</>}/>
    <section className="panel"><div className="filter-line"><input aria-label="Tìm nhà cung cấp" placeholder="Tìm tên hoặc mã NCC…" value={q} onChange={e=>setQ(e.target.value)}/></div>
      <Load loading={loading} error={error}><Table head={['Mã NCC','Tên nhà cung cấp','Quốc gia','Người liên hệ','Email / điện thoại','Trạng thái','']} empty={!data?.length}>
        {data?.map(x=><tr key={x.id}><td>{x.code}</td><td><button className="text-btn row-link" onClick={()=>setDetail(x)}>{x.name}</button></td><td>{x.country||'—'}</td><td>{x.contact||'—'}</td><td>{x.email||'—'}<small>{x.phone}</small></td><td>{x.active?'Hoạt động':'Đã khóa'}</td>
          <td>{actor.role==='ADMIN'&&<button className="btn icon outline" aria-label="Sửa nhà cung cấp" onClick={()=>open(x)}><Pencil size={15}/></button>}</td></tr>)}
      </Table></Load>
    </section>
    {edit&&<Editor {...edit} close={()=>setEdit(null)} save={async v=>{await send(edit.path,v,edit.method);refresh(x=>x+1);setEdit(null)}}/>}
    {detail&&<Modal title={detail.name} close={()=>setDetail(null)}><div className="modal-content">
      <dl className="details">{[['Địa chỉ',detail.address],['Nhóm vật tư/dịch vụ',detail.service_group],['Ghi chú',detail.note]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'—'}</dd></div>)}</dl>
      <h3>Hợp đồng trong phạm vi truy cập</h3><Load loading={contracts.loading} error={contracts.error}><Table head={['Số hợp đồng','Số ĐH','Giá trị (VNĐ)']} empty={!contracts.data?.length}>{contracts.data?.map(x=><tr key={x.id}><td><a className="row-link" href={'#order/'+x.part_id+'?tab=contracts'}>{x.number}</a></td><td>{x.order_no}</td><td>{x.value_vnd==null?'—':fmt(x.value_vnd)}</td></tr>)}</Table></Load>
    </div></Modal>}
  </>
}
export function Members({options,changed}:{options:Options;changed:()=>void}) {
  const [version,refresh]=useState(0),[edit,setEdit]=useState<Edit|null>(null),[credential,setCredential]=useState<Row|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const result=useLoad<Row[]>('/members',version)
  const fields=[field('username','Username',{required:true}),field('name','Họ và tên',{required:true}),field('email','Email',{kind:'email'}),
    field('department_id','Phòng/Ban',{choices:choices(options.departments)}),field('job_title','Chức vụ'),field('phone','Điện thoại'),
    field('role','Vai trò',{choices:[['USER','Nhân viên'],['ADMIN','Quản trị viên']],required:true}),field('active','Trạng thái',{choices:park,required:true}),field('can_email','Quyền gửi Outlook',{choices:yn,required:true})]
  const open=(x?:Row)=>setEdit({title:x?'Sửa thành viên':'Thêm thành viên',initial:x||{role:'USER',active:1,can_email:0},fields,path:'/members'+(x?'/'+x.id:''),method:x?'PUT':'POST'})
  const update=()=>{refresh(x=>x+1);changed()}
  const action=async(x:Row,reset:boolean)=>{
    if(!window.confirm((reset?'Cấp mật khẩu tạm thời cho ':'Xóa mềm tài khoản ')+x.username+'?')) return
    setBusy(true);setError('')
    try {
      const response=await send('/members/'+x.id+(reset?'/reset':''),reset?{}:undefined,reset?'POST':'DELETE')
      if(reset)setCredential({username:x.username,password:response.temporary_password})
      update()
    }catch(e){setError(err(e))}finally{setBusy(false)}
  }
  return <>
    <Header title="Danh mục thành viên" description="Cấp tài khoản cá nhân, phân quyền và quản lý trạng thái truy cập." actions={<>
      <a className="btn outline" href="#excel?kind=members"><FileUp size={16}/> Nhập thành viên</a><Download kind="members"/>
      <button className="btn primary" onClick={()=>open()}><Plus size={16}/> Thêm thành viên</button></>}/>
    <ErrorLine text={error}/>
    <section className="panel"><Load loading={result.loading} error={result.error}>
      <Table head={['STT','Username','Họ và tên','Email','Phòng/Ban','Chức vụ','Điện thoại','Vai trò','Trạng thái','Ngày tạo','Đăng nhập cuối','Thao tác']} empty={!result.data?.length}>
        {result.data?.map((x,i)=><tr key={x.id}><td>{i+1}</td><td className="row-link">{x.username}</td><td>{x.name}</td><td>{x.email||'—'}</td><td>{x.department||'—'}</td><td>{x.job_title||'—'}</td><td>{x.phone||'—'}</td>
          <td>{x.role}</td><td><span className={'tag '+(x.active?'good':'bad')}>{x.active?'Hoạt động':'Đã khóa'}</span></td><td>{formatDateTime(x.created_at)}</td><td>{formatDateTime(x.last_login_at)}</td>
          <td><div className="actions"><button className="btn icon outline" aria-label="Sửa thành viên" onClick={()=>open(x)}><Pencil size={15}/></button>
            <button className="btn icon outline" aria-label="Cấp lại mật khẩu" disabled={busy} onClick={()=>void action(x,true)}><KeyRound size={15}/></button>
            <button className="btn icon danger" aria-label="Xóa thành viên" disabled={busy} onClick={()=>void action(x,false)}><Trash2 size={15}/></button></div></td></tr>)}
      </Table>
    </Load></section>
    {edit&&<Editor {...edit} close={()=>setEdit(null)} save={async v=>{const res=await send(edit.path,v,edit.method);setEdit(null);update();if(res.temporary_password)setCredential({username:v.username,password:res.temporary_password})}}/>}
    {credential&&<Modal title="Mật khẩu tạm thời" close={()=>setCredential(null)}><div className="modal-content">
      <p>Chuyển riêng cho người dùng. Mật khẩu này chỉ hiển thị một lần và phải đổi ở lần đăng nhập đầu.</p>
      <pre>{credential.username}{'\n'}{credential.password}</pre>
      <button className="btn primary" onClick={()=>{void navigator.clipboard.writeText(credential.username+'\t'+credential.password)}}>Sao chép</button>
    </div></Modal>}
  </>
}
export function Catalogs({options,changed}:{options:Options;changed:()=>void}) {
  const [kind,setKind]=useState('tech'),[edit,setEdit]=useState<Edit|null>(null)
  const group=kind==='departments'||kind==='stages'?kind:'catalog'
  const items=kind==='departments'?options.departments:kind==='stages'?options.stages:kind==='owners'?options.owners:kind==='suppliers'?options.suppliers:options.entries.filter(x=>x.category===kind)
  const open=(x?:Row)=>setEdit({title:x?'Cập nhật danh mục':'Thêm danh mục',initial:x||{active:1,category:kind},path:'/directory/'+group+(x?'/'+x.id:''),method:x?'PUT':'POST',
    fields:[...(group==='catalog'?[field('code','Mã',{required:true})]:[]),field('name','Tên danh mục',{required:true}),field('active','Trạng thái',{choices:park,required:true})]})
  return <>
    <Header title="Danh mục dùng chung" description="Quản lý mã nghiệp vụ, phòng ban và danh mục mua sắm." actions={kind==='owners'?<a className="btn outline" href="#members">Quản lý thành viên</a>:kind==='suppliers'?<a className="btn outline" href="#suppliers">Quản lý nhà cung cấp</a>:kind!=='stages'&&<button className="btn primary" onClick={()=>open()}><Plus size={16}/> Thêm danh mục</button>}/>
    <section className="panel"><div className="filter-line"><label>Danh mục <select value={kind} onChange={e=>setKind(e.target.value)}>
      {Object.entries({...CATALOGS,departments:'Phòng/Ban',stages:'Giai đoạn mua sắm',owners:'Người thực hiện',suppliers:'Nhà cung cấp'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label></div>
      <Table head={['Mã','Tên','Trạng thái','']} empty={!items.length}>{items.map(x=><tr key={x.id}><td>{x.code||x.username||(kind==='stages'?x.id:'—')}</td><td>{x.name}</td><td>{x.active?'Hoạt động':'Đã khóa'}</td>
        <td>{!['owners','suppliers'].includes(kind)&&<button className="btn icon outline" aria-label="Sửa danh mục" onClick={()=>open(x)}><Pencil size={15}/></button>}</td></tr>)}</Table>
    </section>
    {edit&&<Editor {...edit} close={()=>setEdit(null)} save={async v=>{await send(edit.path,v,edit.method);changed();setEdit(null)}}/>}
  </>
}
export function Audit() {
  const [page,setPage]=useState(1),[filter,setFilter]=useState(''),[detail,setDetail]=useState<Row|null>(null)
  const result=useLoad<Row[]>('/audit?'+params({page,event:filter}))
  return <>
    <Header title="Audit & Nhật ký" description="Tra cứu thao tác đăng nhập, chỉnh sửa, nhập xuất và gửi báo cáo."/>
    <section className="panel"><div className="filter-line"><label>Sự kiện <input placeholder="Ví dụ STAGE" value={filter} onChange={e=>{setFilter(e.target.value.toUpperCase());setPage(1)}}/></label></div>
      <Load loading={result.loading} error={result.error}><Table head={['Thời gian','Người thực hiện','Sự kiện','Đối tượng','Chi tiết']} empty={!result.data?.length}>
        {result.data?.map(x=><tr key={x.id}><td>{formatDateTime(x.created_at)}</td><td>{x.actor_name||'—'}</td><td>{x.event}</td><td>{x.entity}</td><td><button className="btn outline" onClick={()=>setDetail(x)}>Xem thay đổi</button></td></tr>)}
      </Table></Load><div className="pager"><span>Trang {page}</span><div><button className="btn outline" disabled={page<=1} onClick={()=>setPage(x=>x-1)}>Trang trước</button>
        <button className="btn outline" disabled={(result.data?.length||0)<100} onClick={()=>setPage(x=>x+1)}>Trang sau</button></div></div>
    </section>
    {detail&&<Modal close={()=>setDetail(null)} title={'Chi tiết '+detail.event}><div className="modal-content"><div className="compare"><div><h3>Trước</h3><pre>{pretty(detail.before_json)}</pre></div><div><h3>Sau</h3><pre>{pretty(detail.after_json)}</pre></div></div></div></Modal>}
  </>
}
const pretty=(x:string|null)=>x?JSON.stringify(JSON.parse(x),null,2):'—'

async function readWorkbook(file:File,kind:string) {
  if(!/\.xlsx$/i.test(file.name)||file.size>8*1024*1024) throw new Error('Chọn tệp .xlsx tối đa 8 MB.')
  const {default:ExcelJS}=await import('exceljs')
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(await file.arrayBuffer())
  const sheet=book.worksheets[0]
  if(!sheet) throw new Error('Tệp cần có sheet dữ liệu đầu tiên.')
  const expected=kind==='members'?MEMBER_COLUMNS:ORDER_COLUMNS
  const mapping=new Map<number,string>()
  const normalize=(s:string)=>s.trim().normalize('NFC').toLocaleLowerCase('vi')
  sheet.getRow(1).eachCell((cell,column)=>{
    const match=expected.find(([key,label])=>normalize(label)===normalize(cell.text)||key===normalize(cell.text))
    if(match) {
      if([...mapping.values()].includes(match[0])) throw new Error('Cột trùng: '+match[1])
      mapping.set(column,match[0])
    }
  })
  const required=kind==='members'?['username','name']:['title']
  if(required.some(x=>![...mapping.values()].includes(x))) throw new Error('Thiếu tiêu đề bắt buộc. Tải file mẫu và giữ nguyên dòng đầu.')
  const data:Row[]=[]
  sheet.eachRow((row,index)=>{
    if(index===1) return
    const item:Row={line:index}
    for(const [column,key] of mapping) {
      const c=row.getCell(column),v=c.value
      if(v==null) continue
      if(v instanceof Date) item[key]=v.toISOString().slice(0,10)
      else if(typeof v==='object'&&('formula' in v||'sharedFormula' in v)) throw new Error('Dòng '+index+' có ô công thức. Dán giá trị trước khi nhập.')
      else item[key]=typeof v==='number'||typeof v==='boolean'?v:c.text.trim()
    }
    if(Object.keys(item).length>1) data.push(item)
  })
  if(!data.length||data.length>250) throw new Error('Mỗi file cần 1–250 dòng dữ liệu.')
  return data
}
export function Excel({actor,initial,changed}:{actor:Person;initial:Filters;changed:()=>void}) {
  const [kind,setKind]=useState(initial.kind==='members'&&actor.role==='ADMIN'?'members':'orders'),[mode,setMode]=useState('skip'),
    [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState<Row|null>(null),[creds,setCreds]=useState<Row[]>([]),
    [error,setError]=useState(''),[info,setInfo]=useState(''),[busy,setBusy]=useState(false),[cursor,setCursor]=useState(0)
  const reset=()=>{setPreview(null);setCreds([]);setInfo('');setError('');setCursor(0)}
  const view=async()=>{
    if(!file) return
    reset();setBusy(true)
    try {const rows=await readWorkbook(file,kind);setPreview(await send('/import/preview',{kind,mode,rows}))}
    catch(e){setError(err(e))}finally{setBusy(false)}
  }
  const commit=async()=>{
    if(!preview?.id||!window.confirm('Lưu '+preview.valid+' dòng hợp lệ? Các dòng báo lỗi và dòng bỏ qua sẽ được giữ ngoài đợt nhập.')) return
    let step=cursor
    setBusy(true);setError('')
    try {
      while(step<preview.valid) {
        const result=await send('/import/'+preview.id+'/commit',{cursor:step})
        if(result.cursor<=step) throw new Error('Không tiến được đợt nhập. Tải lại bản xem trước.')
        step=result.cursor;setCursor(step);setInfo('Đã xử lý '+step+' / '+result.total+' dòng hợp lệ.')
        if(result.credentials.length)setCreds(old=>[...old,...result.credentials])
      }
      changed()
    } catch(e){setError(err(e))}finally{setBusy(false)}
  }
  return <>
    <Header title="Import / Export Excel" description="Tải mẫu, kiểm tra dữ liệu và xác nhận nhập các dòng hợp lệ."
      actions={<><Download kind={kind==='members'?'member-template':'order-template'}>Tải Excel mẫu</Download><Download kind={kind}/></>}/>
    <section className="panel detail-panel"><div className="panel-head"><h2><FileSpreadsheet size={17}/> Nhập dữ liệu từ Excel</h2></div>
      <div className="pad-side form-stack">
        <div className="form-grid">
          <label>Loại dữ liệu<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value);reset()}}><option value="orders">Đơn hàng</option>{actor.role==='ADMIN'&&<option value="members">Thành viên</option>}</select></label>
          <label>Chế độ nhập<select value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);reset()}}><option value="skip">Thêm mới và bỏ qua dòng trùng</option><option value="add">Thêm mới và báo lỗi dòng trùng</option><option value="update">Cập nhật theo ID</option></select></label>
          <label className="wide">Tệp Excel<input aria-label="Tệp Excel" type="file" accept=".xlsx" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);reset()}}/></label>
        </div>
        <div className="actions"><button className="btn primary" disabled={!file||busy} onClick={()=>void view()}><FileUp size={16}/> Xem trước dữ liệu</button>
          {preview?.id&&<button className="btn xlsx" disabled={busy||cursor>=preview.valid} onClick={()=>void commit()}>{cursor?'Tiếp tục nhập':'Xác nhận nhập '+preview.valid+' dòng hợp lệ'}</button>}</div>
        {busy&&<p role="status" className="muted">Đang xử lý…</p>}{info&&<div className="message success">{info}</div>}<ErrorLine text={error}/>
      </div>
      {preview&&<><div className="panel-head"><h2>Bản xem trước</h2><span>{preview.valid} hợp lệ · {preview.errors} có lỗi</span></div>
        <Table head={['Dòng','Bản ghi','Xử lý','Chi tiết']}>{preview.rows.map((x:Row)=><tr key={x.line}><td>{x.line}</td><td>{x.label||'—'}</td><td><span className={'tag '+(x.action==='error'?'bad':x.action==='skip'?'neutral':'good')}>{({create:'Thêm mới',update:'Cập nhật',skip:'Bỏ qua',error:'Có lỗi'} as Row)[x.action]}</span></td><td>{x.message||'—'}</td></tr>)}</Table></>}
    </section>
    {!!creds.length&&<section className="panel detail-panel"><div className="panel-head"><h2><LockKeyhole size={17}/> Mật khẩu tạm thời của đợt nhập</h2>
      <button className="btn outline" onClick={()=>{void navigator.clipboard.writeText(creds.map(x=>x.username+'\t'+x.password).join('\n'))}}>Sao chép</button></div>
      <p className="muted pad-side">Chuyển riêng cho từng người trước khi rời màn hình.</p><Table head={['Username','Mật khẩu tạm thời']}>{creds.map(x=><tr key={x.username}><td>{x.username}</td><td><code>{x.password}</code></td></tr>)}</Table>
    </section>}
  </>
}

export function Settings({options,changed}:{options:Options;changed:()=>void}) {
  const [edit,setEdit]=useState(false),[rev,refresh]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const backups=useLoad<Row[]>('/backup',rev)
  const fields=[field('name','Tên website',{required:true}),field('organization','Tên nhà máy',{required:true}),
    field('logo','Ký hiệu logo (tối đa 6 ký tự)'),field('warn_days','Số ngày cảnh báo trước hạn',{kind:'number',required:true}),
    field('report_year','Năm báo cáo ưu tiên',{kind:'number'}),field('report_week','Tuần báo cáo ưu tiên',{kind:'number'})]
  return <>
    <Header title="Cấu hình hệ thống" description="Thiết lập nhận diện, kỳ báo cáo ưu tiên và sao lưu." actions={<button className="btn primary" onClick={()=>setEdit(true)}><Pencil size={16}/> Sửa thiết lập</button>}/>
    <section className="panel detail-panel"><div className="panel-head"><h2>Thiết lập đang áp dụng</h2><a className="btn outline" href="#outlook"><Mail size={16}/> Cấu hình Outlook</a></div>
      <div className="pad-side actions">
        <label className="btn outline file-btn"><FileUp size={15}/> Tải logo PNG<input aria-label="Tải logo PNG" type="file" accept="image/png" disabled={busy} onChange={async e=>{
          const file=e.target.files?.[0];e.target.value='';if(!file)return
          setBusy(true);setError('');try {await api('/settings/logo',{method:'PUT',body:file});changed()}catch(e){setError(err(e))}finally{setBusy(false)}
        }}/></label>
        {!!options.settings.logo_image&&<button className="btn outline" disabled={busy} onClick={async()=>{
          setBusy(true);setError('');try {await send('/settings/logo',undefined,'DELETE');changed()}catch(e){setError(err(e))}finally{setBusy(false)}
        }}>Bỏ ảnh logo</button>}
      </div>
      <dl className="details pad-side">{fields.map(f=><div key={f.key}><dt>{f.label}</dt><dd>{options.settings[f.key]||'—'}</dd></div>)}</dl>
    </section>
    <section className="panel detail-panel"><div className="panel-head"><h2>Sao lưu nghiệp vụ</h2><button className="btn primary" disabled={busy} onClick={async()=>{
      setBusy(true);setError('');try {await send('/backup',{});refresh(x=>x+1)} catch(e){setError(err(e))} finally {setBusy(false)}
    }}><CloudDownload size={16}/> Tạo bản sao</button></div>
      <div className="pad-side"><ErrorLine text={error}/><p className="muted">Bản sao nghiệp vụ lưu dữ liệu và nhật ký dạng JSON nén. Khôi phục hệ thống đầy đủ bằng bản sao D1 và R2 theo hướng dẫn quản trị.</p></div>
      <Load loading={backups.loading} error={backups.error}><Table head={['Ngày tạo','Người thực hiện','Dung lượng','']} empty={!backups.data?.length}>
        {backups.data?.map(x=><tr key={x.id}><td>{formatDateTime(x.created_at)}</td><td>{x.actor}</td><td>{fmt(x.bytes/1024)} KB</td><td><a className="btn outline" href={'/api/backup/'+x.id} download><DownloadIcon size={15}/> Tải bản sao</a></td></tr>)}
      </Table></Load>
    </section>
    {edit&&<Editor title="Cập nhật thiết lập" initial={options.settings} fields={fields} close={()=>setEdit(false)} save={async v=>{await send('/settings',v,'PUT');setEdit(false);changed()}}/>}
  </>
}
export function Guide() {
  return <><Header title="Hướng dẫn sử dụng" description="Các thao tác trên hệ thống quản lý đơn hàng mua sắm."/><section className="panel detail-panel guide">
    {guide.map(([title,body])=><details key={title}><summary>{title}</summary><p>{body}</p></details>)}
  </section></>
}
