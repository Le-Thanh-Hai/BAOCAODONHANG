import {useEffect,useState} from 'react'
import {CalendarDays,FileOutput,GitCompareArrows,Mail,Plus} from 'lucide-react'
import {reportingWeek,weekRange} from '../shared/model'
import {type Filters,type Options,type Person,type Row,Download,Editor,Empty,ErrorLine,Header,Load,Pager,Stage,Table,err,fmt,formatDate,formatDateTime,params,send,useLoad} from './ui'
import {FilterBar,weeklyFields} from './orders'

const weekOptions=(year:string)=>Array.from({length:reportingWeek((year||String(reportingWeek().year))+'-12-28').week||52},(_,i)=>i+1)
export function Weekly({options,actor,initial}:{options:Options;actor:Person;initial:Filters}) {
  const now=reportingWeek(),[filters,set]=useState<Filters>({year:initial.year||options.settings.report_year||String(now.year),week:initial.week||options.settings.report_week||String(now.week),
    q:'',stage:initial.stage||'',owner:initial.owner||'',compare_year:'',compare_week:''}),[compare,show]=useState(false),[edit,setEdit]=useState<Row|null>(null),
    [version,refresh]=useState(0),[mode,setMode]=useState('reported'),[page,setPage]=useState(1)
  const {data,error,loading}=useLoad<Row>('/weekly?'+params({...filters,...(!compare?{compare_year:'',compare_week:''}:{})}),version)
  const available=useLoad<Row>(mode==='orders'?'/orders?'+params({q:filters.q,stage:filters.stage,owner:filters.owner,page}):'',version)
  const change=(key:string,value:string)=>{set(old=>({...old,[key]:value}));setPage(1)}
  const historyById=new Map<String,Row>((data?.items??[]).map((x:Row)=>[x.id,x]))
  const comparedById=new Map<String,Row>((data?.previous??[]).map((x:Row)=>[x.id,x]))
  const allIds=new Set([...historyById.keys(),...(compare?[...comparedById.keys()]:[])])
  const range=weekRange(Number(filters.year),Number(filters.week))
  const compareDefault=()=>{
    const date=new Date(Date.parse(range.start)-7*86400000).toISOString().slice(0,10)
    const previous=reportingWeek(date)
    set(x=>({...x,compare_year:String(previous.year),compare_week:String(previous.week)}));show(!compare)
  }
  return <>
    <Header title={'Báo cáo tuần '+filters.week+' / '+filters.year} description={'Tình hình thực hiện đơn hàng chi tiết · '+formatDate(range.start)+' – '+formatDate(range.end)}
      actions={<><Download kind="weekly" filters={filters}/><Download kind="weekly" format="pdf" filters={filters}/>
        {(actor.role==='ADMIN'||actor.can_email>0)&&<a className="btn outline" href={'#outlook?'+params({...filters,kind:'weekly'})}><Mail size={16}/> Gửi Outlook</a>}</>}/>
    <section className="panel">
      <div className="filter-line">
        <CalendarDays size={18}/><input aria-label="Năm báo cáo" type="number" min="2000" max="2100" value={filters.year} onChange={e=>{const year=e.target.value;set(x=>({...x,year,week:String(Math.min(Number(x.week),weekOptions(year).length))}))}}/>
        <select aria-label="Tuần báo cáo" value={filters.week} onChange={e=>change('week',e.target.value)}>{weekOptions(filters.year).map(i=><option key={i} value={i}>Tuần {i}</option>)}</select>
        <input aria-label="Tìm đơn hàng trong tuần" placeholder="Tìm đơn hàng…" value={filters.q} onChange={e=>change('q',e.target.value)}/>
        <select aria-label="Người thực hiện" value={filters.owner} onChange={e=>change('owner',e.target.value)}><option value="">Tất cả người thực hiện</option>{options.owners.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <select aria-label="Giai đoạn" value={filters.stage} onChange={e=>change('stage',e.target.value)}><option value="">Tất cả giai đoạn</option>{options.stages.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <button className="btn outline" onClick={compareDefault}><GitCompareArrows size={16}/> {compare?'Đóng so sánh':'So sánh tuần'}</button>
      </div>
      {compare&&<div className="filter-line compact"><label>So với năm <input type="number" min="2000" max="2100" value={filters.compare_year} onChange={e=>change('compare_year',e.target.value)}/></label>
        <label>Tuần <select value={filters.compare_week} onChange={e=>change('compare_week',e.target.value)}>{weekOptions(filters.compare_year).map(i=><option key={i} value={i}>{i}</option>)}</select></label></div>}
      <div className="tabs inset"><button aria-selected={mode==='reported'} onClick={()=>setMode('reported')}>Đã có báo cáo</button><button aria-selected={mode==='orders'} onClick={()=>setMode('orders')}>Chọn đơn để cập nhật</button></div>
      {mode==='reported'&&<Load loading={loading} error={error}>
        <Table head={['Số ĐH','Tên đơn hàng','Người thực hiện','Giai đoạn',...(compare?['Tuần '+filters.compare_week+'/'+filters.compare_year]:[]),'Tuần '+filters.week+'/'+filters.year,'Vướng mắc / kế hoạch','Phiên bản','']} empty={!allIds.size}>
          {[...allIds].map(id=>{
            const current=historyById.get(id),previous=comparedById.get(id),item=current||previous!
            return <tr key={String(id)}><td>{item.archived_at?item.order_no:<a className="row-link" href={'#order/'+id+'?tab=weekly'}>{item.order_no||item.request_no||'Mở đơn'}</a>}</td>
              <td className="title-cell">{item.title}</td><td>{item.owner}</td><td><Stage value={item.stage_id}/></td>
              {compare&&<td className="title-cell prewrap">{previous?.progress??'Chưa có'}</td>}
              <td className="title-cell prewrap">{current?.progress??'Chưa có'}</td>
              <td className="title-cell">{[current?.obstacles,current?.delay_reason,current?.action_plan].filter(Boolean).join(' · ')||'—'}<small>{formatDate(current?.expected_on)}</small></td>
              <td>{current?.revision?'#'+current.revision:'—'}</td><td>{!item.archived_at&&<button className="btn outline" onClick={()=>setEdit({id,...current})}>Cập nhật</button>}</td></tr>
          })}
        </Table>
      </Load>}
      {mode==='orders'&&<Load loading={available.loading} error={available.error}>{available.data&&<>
        <Table head={['Số ĐH','Tên đơn hàng','Người thực hiện','Giai đoạn','Trong tuần','']} empty={!available.data.items.length}>
          {available.data.items.map((x:Row)=><tr key={x.id}><td><a className="row-link" href={'#order/'+x.id}>{x.order_no||x.request_no||'Mở đơn'}</a></td><td className="title-cell">{x.title}</td><td>{x.owner}</td><td><Stage value={x.stage_id}/></td>
            <td>{historyById.has(x.id)?'Đã cập nhật':'Chưa cập nhật'}</td><td><button className="btn outline" onClick={()=>setEdit({id:x.id,...historyById.get(x.id)})}><Plus size={15}/> Ghi báo cáo</button></td></tr>)}
        </Table><Pager page={page} limit={available.data.limit} total={available.data.total} onPage={setPage}/>
      </>}</Load>}
    </section>
    {edit&&<Editor title="Ghi phiên bản báo cáo tuần" close={()=>setEdit(null)} fields={weeklyFields} initial={{...edit,year:filters.year,week:filters.week}}
      save={async v=>{await send('/orders/'+edit.id+'/weekly',v);setEdit(null);refresh(x=>x+1)}}/>}
  </>
}
export function Reports({options,actor,initial,contractOnly=false}:{options:Options;actor:Person;initial:Filters;contractOnly?:boolean}) {
  const [kind,select]=useState(contractOnly?'contracts':initial.tab==='overdue'?'overdue':'orders'),[filters,set]=useState<Filters>(()=>Object.fromEntries(Object.entries(initial).filter(([k])=>k!=='tab'))),[page,setPage]=useState(1)
  const query={...filters,...(kind==='overdue'?{overdue:'1'}:{})}
  const load=useLoad<Row[]|Row>((kind==='contracts'?'/contracts':'/orders')+'?'+params({...query,...(kind!=='contracts'?{page,limit:30}:{})}))
  const data=Array.isArray(load.data)?load.data.slice((page-1)*30,page*30):load.data?.items??[]
  const total=Array.isArray(load.data)?load.data.length:load.data?.total||0
  const period=(value:string)=>{
    if(!value){set(x=>({...x,from:'',to:''}));setPage(1);return}
    const now=new Date(),year=now.getFullYear(),month=now.getMonth()
    const start=value==='month'?month:value==='quarter'?Math.floor(month/3)*3:0
    const end=value==='month'?month+1:value==='quarter'?start+3:12
    const iso=(y:number,m:number,d:number)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10)
    set(x=>({...x,from:iso(year,start,1),to:iso(year,end,0)}));setPage(1)
  }
  return <>
    <Header title={contractOnly?'Hợp đồng & giao hàng':'Báo cáo tổng hợp'} description={contractOnly?'Tra cứu hợp đồng và mở chi tiết các đợt giao.':'Lọc theo người thực hiện, giai đoạn, nhà cung cấp, hợp đồng hoặc kỳ báo cáo.'}
      actions={<><Download kind={kind} filters={query}/><Download kind={kind} format="pdf" filters={query}/>{(actor.role==='ADMIN'||actor.can_email>0)&&<a className="btn outline" href={'#outlook?'+params({...query,kind})}><Mail size={16}/> Gửi Outlook</a>}</>}/>
    <section className="panel">
      {!contractOnly&&<div className="tabs inset">{[['orders','Đơn hàng'],['contracts','Hợp đồng'],['overdue','Quá hạn giao']].map(([key,label])=><button key={key} aria-selected={kind===key} onClick={()=>{select(key);setPage(1)}}>{label}</button>)}
        <a className="btn subtle" href="#weekly"><FileOutput size={16}/> Báo cáo tuần</a></div>}
      <FilterBar filters={filters} options={options} set={value=>{set(value);setPage(1)}}/>
      {!contractOnly&&<div className="filter-line compact"><label>Kỳ ngày tạo đơn <select defaultValue="" onChange={e=>period(e.target.value)}>
        <option value="">Tất cả</option><option value="month">Tháng này</option><option value="quarter">Quý này</option><option value="year">Năm nay</option>
      </select></label></div>}
      <Load loading={load.loading} error={load.error}>
        {kind==='contracts'?<Table head={['Số hợp đồng','Số ĐH','Nhà cung cấp','Ngày ký','Giá trị (VNĐ)','Dự kiến giao','Thực tế','Số đợt','Nghiệm thu / thanh toán']} empty={!data.length}>
          {data.map((x:Row)=><tr key={x.id}><td><a className="row-link" href={'#order/'+x.part_id+'?tab=contracts'}>{x.number}</a></td><td>{x.order_no||'—'}</td><td>{x.supplier||'—'}</td><td>{formatDate(x.signed_on)}</td><td>{x.value_vnd==null?'—':fmt(x.value_vnd)}</td>
            <td>{formatDate(x.expected_on)}</td><td>{formatDate(x.delivered_on)}</td><td>{x.installments} / {x.open_installments} mở</td><td>{x.acceptance==='ACCEPTED'?'Đã nghiệm thu':'Chờ nghiệm thu'} · {x.payment==='PAID'?'Đã thanh toán':x.payment==='PARTIAL'?'Thanh toán một phần':'Chưa thanh toán'}</td></tr>)}
        </Table>:<Table head={['Số ĐH','Mã KT','Tên đơn hàng','Người thực hiện','KH/PS','Giai đoạn','Hợp đồng','Dự kiến giao','Tuần gần nhất']} empty={!data.length}>
          {data.map((x:Row)=><tr key={x.id}><td><a className="row-link" href={'#order/'+x.id}>{x.order_no||x.request_no||'Mở đơn'}</a></td><td>{x.tech_code||'—'}</td><td className="title-cell">{x.title}</td><td>{x.owner}</td><td>{x.plan}</td><td><Stage value={x.stage_id}/></td><td>{x.contract_numbers||'—'}</td><td>{formatDate(x.contract_expected)}</td><td>{x.latest_week||'—'}</td></tr>)}
        </Table>}
        <Pager page={page} limit={30} total={total} onPage={setPage}/>
      </Load>
    </section>
  </>
}
