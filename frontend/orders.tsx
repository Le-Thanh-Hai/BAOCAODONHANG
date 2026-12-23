import {useState,type ReactNode} from 'react'
import {ArrowDownUp,ArrowLeft,ChevronRight,ClipboardCheck,Copy,FileText,Paperclip,Pencil,Plus,Search,SlidersHorizontal,Trash2,Truck} from 'lucide-react'
import {reportingWeek} from '../shared/model'
import {type FieldDef,type Filters,type Options,type Person,type Row,Download,Editor,Empty,ErrorLine,Fields,Header,Load,Pager,Stage,Table,api,choices,err,fmt,formatDate,formatDateTime,optionsFor,params,send,stageChoices,useLoad} from './ui'

const common:[string,string][]=[['0','Không'],['1','Có']]
const deliveryChoices:[string,string][]=[['PENDING','Chưa giao'],['PARTIAL','Giao một phần'],['DELIVERED','Đã giao'],['ACCEPTANCE','Chờ nghiệm thu'],['PAYMENT','Chờ thanh toán']]
export const acceptChoices:[string,string][]=[['PENDING','Chờ nghiệm thu'],['ACCEPTED','Đã nghiệm thu']]
export const payChoices:[string,string][]=[['PENDING','Chưa thanh toán'],['PARTIAL','Thanh toán một phần'],['PAID','Đã thanh toán']]
const f=(key:string,label:string,more:Partial<FieldDef>={}):FieldDef=>({key,label,...more})
function orderFields(o:Options,actor:Person,creating:boolean):FieldDef[] {
  return [
    f('title','Tên đơn hàng',{required:true,wide:true}),f('tech_code','Mã KT'),f('request_no','Số YCMS/DV'),f('order_no','Số ĐH thực hiện'),
    ...(actor.role==='ADMIN'?[f('owner_id','Người thực hiện',{choices:choices(o.owners),required:true})]:[]),
    f('plan_type','KH/PS',{choices:optionsFor(o,'plan'),required:creating}),f('part_no','Số phần'),f('part_name','Tên phần',{wide:true}),
    ...(creating?[f('stage_id','Giai đoạn ban đầu',{choices:stageChoices(o),required:true})]:[]),
    f('order_type_id','Loại đơn hàng',{choices:optionsFor(o,'order_type')}),f('material_type_id','Loại vật tư',{choices:optionsFor(o,'material')}),
    f('note','Ghi chú',{kind:'textarea',wide:true})
  ]
}
export function FilterBar({filters,set,options,extra=false}:{filters:Filters;set:(f:Filters)=>void;options:Options;extra?:boolean}) {
  const [open,show]=useState(false)
  const update=(key:string,value:string)=>set({...filters,[key]:value})
  return <>
    <div className="filter-line">
      <label className="search"><Search size={17}/><input aria-label="Tìm đơn hàng" placeholder="Tìm mã KT, số YCMS, số ĐH hoặc tên…" value={filters.q||''} onChange={e=>update('q',e.target.value)}/></label>
      <select aria-label="Giai đoạn" value={filters.stage||''} onChange={e=>update('stage',e.target.value)}><option value="">Tất cả giai đoạn</option>{stageChoices(options).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>
      {options.owners.length>1&&<select aria-label="Người thực hiện" value={filters.owner||''} onChange={e=>update('owner',e.target.value)}><option value="">Tất cả người thực hiện</option>{choices(options.owners).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>}
      <button type="button" className="btn outline" aria-expanded={open} onClick={()=>show(!open)}><SlidersHorizontal size={16}/> Bộ lọc</button>
      {Object.values(filters).some(Boolean)&&<button type="button" className="btn subtle" onClick={()=>set({})}>Xóa lọc</button>}
    </div>
    {open&&<div className="filter-more"><Fields value={filters} change={update} fields={[
      f('tech','Mã KT chính xác'),f('plan','KH/PS',{choices:options.entries.filter(x=>x.category==='plan'&&x.active).map(x=>[x.code,x.name])}),
      f('supplier','Nhà cung cấp',{choices:choices(options.suppliers)}),f('contract','Số hợp đồng'),f('delivery','Tình hình giao hàng',{choices:deliveryChoices}),
      f('order_type','Loại đơn hàng',{choices:optionsFor(options,'order_type')}),f('material','Loại vật tư',{choices:optionsFor(options,'material')}),
      f('from','Đơn tạo từ ngày',{kind:'date'}),f('to','Đơn tạo đến ngày',{kind:'date'}),
      ...(extra?[f('overdue','Quá hạn giao',{choices:common})]:[])
    ]}/></div>}
  </>
}
export function OrderList({options,actor,initial,workflow=false}:{options:Options;actor:Person;initial:Filters;workflow?:boolean}) {
  const [filters,setFilters]=useState(initial),[page,setPage]=useState(1),[sort,setSort]=useState('updated'),[direction,setDirection]=useState('desc'),[creating,create]=useState(false)
  const {data,error,loading}=useLoad<Row>('/orders?'+params({...filters,page,sort,direction}))
  const sorting=(key:string,label:string)=><button type="button" className="sort" onClick={()=>{setDirection(sort===key&&direction==='asc'?'desc':'asc');setSort(key);setPage(1)}}>{label}<ArrowDownUp size={12}/></button>
  return <>
    <Header title={workflow?'Theo dõi tiến độ':'Danh sách YCMS / Đơn hàng'}
      description={workflow?'Chọn đơn hàng để xác nhận giai đoạn và xem lịch sử thực hiện.':'Quản lý yêu cầu mua sắm, phần công việc và đơn hàng được phân công.'}
      actions={<><Download kind="orders" filters={filters}/><button className="btn primary" onClick={()=>create(true)}><Plus size={17}/> Thêm đơn hàng</button></>}/>
    <section className="panel">
      <FilterBar options={options} filters={filters} set={x=>{setFilters(x);setPage(1)}} extra/>
      <Load loading={loading} error={error}>{data&&<>
        <Table head={['STT',sorting('tech','Mã KT'),'Số YCMS/DV',sorting('order','Số ĐH'),sorting('title','Tên đơn hàng'),'Số phần',sorting('owner','Người thực hiện'),'KH/PS',sorting('stage','Giai đoạn'),'Báo cáo tuần','']} empty={!data.items.length}>
          {data.items.map((row:Row,i:number)=><tr key={row.id}><td>{(page-1)*data.limit+i+1}</td><td>{row.tech_code||'—'}</td><td>{row.request_no||'—'}</td><td><a className="row-link" href={'#order/'+row.id+(workflow?'?tab=stage':'')}>{row.order_no||'Mở đơn'}</a></td><td className="title-cell">{row.title}</td><td>{row.part_no||'—'}</td><td>{row.owner}</td><td>{row.plan}</td><td><Stage value={row.stage_id}/></td><td>{row.latest_week||'—'}</td><td><a className="btn icon outline" aria-label={'Mở '+row.title} href={'#order/'+row.id+(workflow?'?tab=stage':'')}><ChevronRight size={15}/></a></td></tr>)}
        </Table><Pager page={page} limit={data.limit} total={data.total} onPage={setPage}/>
      </>}</Load>
    </section>
    {creating&&<Editor title="Thêm đơn hàng" close={()=>create(false)} initial={{plan_type:'type-kh',stage_id:1,owner_id:actor.id}}
      fields={orderFields(options,actor,true)} save={async v=>{const {id}=await send('/orders',v);location.hash='order/'+id}}/>}
  </>
}

const contractFields=(o:Options):FieldDef[]=>[
  f('number','Số hợp đồng',{required:true}),f('signed_on','Ngày ký hợp đồng',{kind:'date'}),
  f('supplier_id','Nhà cung cấp',{choices:choices(o.suppliers)}),f('value_vnd','Giá trị (VNĐ)',{kind:'number'}),
  f('expected_on','Ngày dự kiến giao',{kind:'date'}),f('delivered_on','Ngày giao thực tế',{kind:'date'}),
  f('acceptance','Nghiệm thu',{choices:acceptChoices,required:true}),f('payment','Thanh toán',{choices:payChoices,required:true}),
  f('delivery_terms','Điều khoản giao hàng / DV',{kind:'textarea',wide:true}),f('note','Ghi chú',{kind:'textarea',wide:true})
]
const deliveryFields=[f('installment','Đợt số',{kind:'number',required:true}),f('expected_on','Dự kiến giao',{kind:'date'}),
  f('delivered_on','Ngày giao thực tế',{kind:'date'}),f('note','Ghi chú',{kind:'textarea',wide:true})]
export const weeklyFields=[f('year','Năm',{kind:'number',required:true}),f('week','Tuần',{kind:'number',required:true}),
  f('progress','Tình hình thực hiện chi tiết',{wide:true,kind:'textarea',required:true}),f('obstacles','Vướng mắc',{kind:'textarea'}),
  f('delay_reason','Nguyên nhân chậm',{kind:'textarea'}),f('action_plan','Kế hoạch xử lý',{kind:'textarea',wide:true}),f('expected_on','Dự kiến hoàn thành',{kind:'date'})]
const tabs=[['overview','Thông tin đơn hàng'],['stage','Giai đoạn'],['weekly','Báo cáo tuần'],['contracts','Hợp đồng & giao hàng'],['files','Tệp đính kèm']]
type Edit={title:string;initial:Row;fields:FieldDef[];path:string;method?:string;confirm?:boolean}
export function OrderDetail({id,options,actor,initialTab}:{id:string;options:Options;actor:Person;initialTab?:string}) {
  const [version,refresh]=useState(0),[tab,setTab]=useState(initialTab||'overview'),[edit,setEdit]=useState<Edit|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [target,setTarget]=useState('')
  const result=useLoad<Row>('/orders/'+id,version),path='/orders/'+id
  const action=async (fn:()=>Promise<any>)=>{
    setError('');setBusy(true)
    try {await fn();refresh(v=>v+1)} catch(e){setError(err(e))} finally {setBusy(false)}
  }
  const remove=(name:string,url:string)=>{if(window.confirm('Xóa '+name+'? Thông tin lịch sử sẽ được lưu.')) void action(()=>send(url,undefined,'DELETE'))}
  const upload=async (file:File)=>{
    if(file.size>10*1024*1024) throw new Error('Tệp vượt quá 10 MB.')
    const [key,value]=target.split(':')
    await api(path+'/attachments?'+params(key?{[key]:value}:{}),{method:'POST',headers:{'X-File-Name':encodeURIComponent(file.name)},body:file})
  }
  return <Load loading={result.loading&&!result.data} error={result.error}>{result.data&&(()=>{
    const {part,stages,history,contracts,deliveries,attachments}=result.data
    const now=reportingWeek()
    return <>
      <a className="back-link" href="#orders"><ArrowLeft size={15}/> Danh sách đơn hàng</a>
      <Header title={part.order_no||part.request_no||'Chi tiết đơn hàng'} description={part.title} actions={<>
        <button className="btn outline" disabled={busy} onClick={()=>void action(async()=>{const x=await send(path+'/copy',{});location.hash='order/'+x.id})}><Copy size={16}/> Sao chép</button>
        <button className="btn outline" disabled={busy} onClick={()=>setEdit({title:'Sửa đơn hàng',initial:part,fields:orderFields(options,actor,false),path,method:'PUT'})}><Pencil size={15}/> Chỉnh sửa</button>
        <button className="btn danger" disabled={busy} onClick={()=>{if(window.confirm('Xóa mềm đơn hàng này?'))void action(async()=>{await send(path+'?revision='+part.revision,undefined,'DELETE');location.hash='orders'})}}><Trash2 size={15}/> Xóa</button>
      </>}/>
      <ErrorLine text={error}/>
      <div className="tabs" role="tablist" aria-label="Chi tiết đơn hàng">{tabs.map(([key,name])=><button key={key} role="tab" aria-selected={tab===key} onClick={()=>setTab(key)}>{name}</button>)}</div>
      {tab==='overview'&&<section className="panel detail-panel"><h2>Thông tin nghiệp vụ</h2><dl className="details">
        {[
          ['Tên ĐH',part.title],['Mã KT',part.tech_code],['Số YCMS/DV',part.request_no],['Người thực hiện',part.owner],['KH/PS',part.plan],['Số phần',part.part_no],
          ['Tên phần',part.part_name],['Giai đoạn',<Stage value={part.stage_id}/>],['Cập nhật lần cuối',formatDateTime(part.updated_at)],['Mã nguồn',part.source_ref],['Ghi chú',part.note]
        ].map(([k,v])=><div key={String(k)}><dt>{k}</dt><dd>{v||'—'}</dd></div>)}
      </dl></section>}
      {tab==='stage'&&<section className="panel detail-panel"><div className="panel-head"><h2>Nhật ký giai đoạn</h2><button className="btn primary" onClick={()=>setEdit({
        title:'Xác nhận cập nhật giai đoạn',initial:{stage_id:part.stage_id,revision:part.revision,start_on:'',finish_on:''},path:path+'/stage',confirm:true,
        fields:[f('stage_id','Giai đoạn',{choices:stageChoices(options,part.stage_id),required:true}),f('start_on','Ngày bắt đầu',{kind:'date'}),
          f('finish_on','Ngày hoàn thành',{kind:'date'}),f('description','Nội dung thực hiện',{kind:'textarea',wide:true}),f('note','Ghi chú',{kind:'textarea',wide:true})]
      })}><ClipboardCheck size={16}/> Cập nhật giai đoạn</button></div>
        <Table head={['Giai đoạn','Bắt đầu','Hoàn thành','Người cập nhật','Nội dung / ghi chú','Lúc ghi nhận','Tệp']} empty={!stages.length}>
          {stages.map((s:Row)=><tr key={s.id}><td><Stage value={s.stage_id}/></td><td>{formatDate(s.start_on)}</td><td>{formatDate(s.finish_on)}</td><td>{s.actor}</td><td className="title-cell">{[s.description,s.note].filter(Boolean).join(' · ')||'—'}</td><td>{formatDateTime(s.created_at)}</td><td><button className="btn subtle" onClick={()=>{setTarget('stage:'+s.id);setTab('files')}}>Đính kèm</button></td></tr>)}
        </Table>
      </section>}
      {tab==='weekly'&&<section className="panel detail-panel">
        <div className="panel-head"><h2>Lịch sử báo cáo tuần</h2><button className="btn primary" onClick={()=>setEdit({title:'Cập nhật báo cáo tuần',initial:now,fields:weeklyFields,path:path+'/weekly'})}><Plus size={16}/> Cập nhật báo cáo</button></div>
        <Table head={['Tuần / năm','Phiên bản','Tình hình thực hiện','Vướng mắc / nguyên nhân','Xử lý / dự kiến','Người cập nhật','Tệp']} empty={!history.length}>
          {history.map((r:Row)=><tr key={r.id}><td>{r.week}/{r.year}</td><td>#{r.revision}</td><td className="title-cell prewrap">{r.progress}</td><td className="title-cell">{[r.obstacles,r.delay_reason].filter(Boolean).join(' · ')||'—'}</td>
            <td className="title-cell">{r.action_plan||'—'}<small>{formatDate(r.expected_on)}</small></td><td>{r.actor}<small>{formatDateTime(r.created_at)}</small></td>
            <td><button className="btn subtle" onClick={()=>{setTarget('weekly:'+r.id);setTab('files')}}>Đính kèm</button></td></tr>)}
        </Table>
      </section>}
      {tab==='contracts'&&<section className="panel detail-panel"><div className="panel-head"><h2>Hợp đồng và các đợt giao</h2>
        <button className="btn primary" onClick={()=>setEdit({title:'Thêm hợp đồng',initial:{acceptance:'PENDING',payment:'PENDING'},fields:contractFields(options),path:path+'/contracts'})}><Plus size={16}/> Thêm hợp đồng</button></div>
        {!contracts.length&&<Empty>Đơn hàng chưa có hợp đồng.</Empty>}
        {contracts.map((ct:Row)=>{
          const base=path+'/contracts/'+ct.id,parts=deliveries.filter((d:Row)=>d.contract_id===ct.id)
          return <article className="contract" key={ct.id}><div className="panel-head"><div><h3>{ct.number}</h3><p>{ct.supplier||'Chưa có nhà cung cấp'} · Ngày ký {formatDate(ct.signed_on)} · {ct.value_vnd==null?'Chưa nhập giá trị':fmt(ct.value_vnd)+' ₫'}</p></div>
            <div className="actions"><button className="btn outline" onClick={()=>setEdit({title:'Sửa hợp đồng',initial:ct,fields:contractFields(options),path:base,method:'PUT'})}><Pencil size={15}/> Sửa</button>
              <button className="btn danger icon" aria-label="Xóa hợp đồng" onClick={()=>remove('hợp đồng',base+'?revision='+ct.revision)}><Trash2 size={15}/></button></div></div>
            <div className="contract-meta"><span>Dự kiến giao <b>{formatDate(ct.expected_on)}</b></span><span>Giao thực tế <b>{formatDate(ct.delivered_on)}</b></span><span>{acceptChoices.find(x=>x[0]===ct.acceptance)?.[1]}</span><span>{payChoices.find(x=>x[0]===ct.payment)?.[1]}</span></div>
            {ct.delivery_terms&&<p className="prewrap">{ct.delivery_terms}</p>}{ct.note&&<p className="muted">{ct.note}</p>}
            <Table head={['Đợt','Dự kiến giao','Giao thực tế','Tình hình','Ghi chú','Thao tác']} empty={!parts.length}>
              {parts.map((d:Row)=><tr key={d.id}><td>{d.installment}</td><td>{formatDate(d.expected_on)}</td><td>{formatDate(d.delivered_on)}</td><td>{d.delivered_on?'Đã giao':d.expected_on?'Dự kiến giao':'Chưa xác định'}</td><td>{d.note||'—'}</td>
                <td><div className="actions"><button className="btn icon outline" aria-label="Sửa đợt giao" onClick={()=>setEdit({title:'Sửa đợt giao',initial:d,fields:deliveryFields,path:base+'/deliveries/'+d.id,method:'PUT'})}><Pencil size={15}/></button>
                <button className="btn icon danger" aria-label="Xóa đợt giao" onClick={()=>remove('đợt giao',base+'/deliveries/'+d.id+'?revision='+d.revision)}><Trash2 size={15}/></button></div></td></tr>)}
            </Table>
            <button className="btn subtle" onClick={()=>setEdit({title:'Thêm đợt giao',initial:{installment:Math.max(0,...parts.map((d:Row)=>d.installment))+1},fields:deliveryFields,path:base+'/deliveries'})}><Truck size={16}/> Thêm đợt giao</button>
          </article>
        })}
      </section>}
      {tab==='files'&&<section className="panel detail-panel"><div className="panel-head"><h2><Paperclip size={17}/> Tệp đính kèm</h2><div className="actions">
        <select aria-label="Mục đích đính kèm" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Đính vào đơn hàng</option>
          {history.map((item:Row)=><option key={item.id} value={'weekly:'+item.id}>Tuần {item.week}/{item.year} · phiên bản {item.revision}</option>)}
          {stages.map((item:Row)=><option key={item.id} value={'stage:'+item.id}>{item.stage} · {formatDateTime(item.created_at)}</option>)}
        </select><label className="btn primary file-btn"><Plus size={16}/> Tải tệp lên<input aria-label="Tải tệp lên" type="file" accept=".pdf,.xlsx,.docx,.png,.jpg,.jpeg,.webp" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';if(file)void action(()=>upload(file))
        }}/></label></div></div>
        <p className="muted pad-side">PDF, XLSX, DOCX, PNG, JPG hoặc WEBP. Tối đa 10 MB mỗi tệp.</p>
        <Table head={['Tệp','Gắn với','Dung lượng','Ngày tải','']} empty={!attachments.length}>
          {attachments.map((x:Row)=><tr key={x.id}><td><a className="row-link" href={'/api'+path+'/attachments/'+x.id} download><FileText size={15}/> {x.name}</a></td><td>{x.weekly_item_id?'Phiên bản báo cáo tuần':x.stage_item_id?'Giai đoạn':'Đơn hàng'}</td><td>{fmt(x.bytes/1024)} KB</td><td>{formatDateTime(x.created_at)}</td>
            <td><button className="btn danger icon" aria-label="Xóa tệp" onClick={()=>remove('tệp',path+'/attachments/'+x.id)}><Trash2 size={15}/></button></td></tr>)}
        </Table>
      </section>}
      {edit&&<Editor title={edit.title} fields={edit.fields} initial={edit.initial} close={()=>setEdit(null)} button={edit.confirm?'Xác nhận cập nhật':'Lưu'}
        save={async v=>{await send(edit.path,edit.confirm?{...v,confirm:true}:v,edit.method||'POST');setEdit(null);refresh(x=>x+1)}}/>}
    </>
  })()}</Load>
}
