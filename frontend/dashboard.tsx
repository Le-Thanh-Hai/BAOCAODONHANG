import {useState} from 'react'
import {Bar,CartesianGrid,Cell,ComposedChart,Line,Pie,PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Activity,ArrowRight,BarChart3,Bell,CalendarDays,ChartPie,CheckCheck,ClipboardCheck,ClipboardList,Factory,Gavel,Layers3,ListPlus,PackageCheck,Truck,XCircle} from 'lucide-react'
import {reportingWeek,weekRange} from '../shared/model'
import {type Options,type Row,Empty,Header,Load,Stage,Table,fmt,formatDate,params,useLoad} from './ui'

const icons=[ClipboardList,ClipboardCheck,CalendarDays,Gavel,CheckCheck,Truck,PackageCheck,XCircle,Factory]
const alertLabels:Record<string,string>={overdue:'Quá hạn giao',upcoming:'Sắp đến hạn giao',acceptance:'Chờ nghiệm thu',payment:'Chờ thanh toán',pending:'Chưa giao',unscheduled:'Thiếu ngày dự kiến'}
export function Dashboard({options}:{options:Options}) {
  const [interval,setInterval]=useState('month')
  const now=reportingWeek()
  const [period,setPeriod]=useState({year:options.settings.report_year||String(now.year),week:options.settings.report_week||''})
  const {data,error,loading}=useLoad<Row>('/dashboard?'+params(period))
  const colors=['#1262b8','#32a2e3','#16a27b','#d88919','#7962d8','#6e54d5','#168c91','#ce435a','#586e89']
  const metric=[{id:0,label:'Tổng số đơn hàng',n:data?.order_count||0},...(data?.stages||[])]
  const range=period.week?weekRange(Number(period.year),Number(period.week)):null
  const trendMap=new Map<string,{label:string;value:number;valued:number;contracts:number}>()
  for(const m of data?.monthly||[]) {
    const month=Number(m.month.slice(-2)),label=interval==='year'?(period.year||String(now.year)):interval==='quarter'?'Quý '+Math.ceil(month/3):'T'+month
    const point=trendMap.get(label)||{label,value:0,valued:0,contracts:0}
    point.value+=m.value||0;point.valued+=m.valued;point.contracts+=m.contracts
    trendMap.set(label,point)
  }
  const trend=[...trendMap.values()].map(m=>({...m,amount:m.valued?m.value/1e9:null}))
  const indicators=['overdue','upcoming','acceptance','payment']
  return <>
    <Header title="Tổng quan mua sắm" description="Theo dõi đơn hàng, hợp đồng và tiến độ thực hiện."
      actions={<div className="period"><CalendarDays size={17}/><input aria-label="Năm thống kê" type="number" min="2000" max="2100" value={period.year} onChange={e=>setPeriod({...period,year:e.target.value})}/>
        <select aria-label="Tuần báo cáo" value={period.week} onChange={e=>setPeriod({...period,week:e.target.value})}>
          <option value="">Hiện trạng</option>{Array.from({length:reportingWeek((period.year||now.year)+'-12-28').week||52},(_,i)=><option key={i} value={i+1}>Tuần {i+1}</option>)}</select></div>}/>
    {range&&<p className="muted period-note">Báo cáo tuần {period.week} · {formatDate(range.start)} – {formatDate(range.end)}. Giá trị hợp đồng tính theo ngày ký.</p>}
    <Load loading={loading} error={error}>{data&&<>
      <section className="metrics" aria-label="Chỉ số mua sắm">
        {metric.map((m:Row,i:number)=>{
          const Icon=icons[i]
          return <a key={m.id} href={period.week?'#weekly?'+params({...period,stage:m.id||''}):'#orders?'+params({stage:m.id||''})} className={'metric '+(i===0?'metric-main':'')} style={{'--metric':colors[i]} as React.CSSProperties}>
            <span className="metric-icon"><Icon size={19}/></span><strong>{fmt(m.n)}</strong><span>{m.label}</span>
          </a>
        })}
      </section>
      {!data.history&&<section className="alerts-strip" aria-label="Cảnh báo tiến độ">
        {indicators.map((label,i)=><a key={label} href={label==='overdue'?'#reports?tab=overdue':'#contracts?'+params({delivery:label==='acceptance'?'ACCEPTANCE':label==='payment'?'PAYMENT':''})} className={'indicator indicator-'+i}>
          <i/><span>{alertLabels[label]}</span><b>{data.alert_totals.find((x:Row)=>x.label===label)?.n||0}</b>
        </a>)}
      </section>}
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <h2><ChartPie size={17}/> Phân bố theo giai đoạn</h2>
          {data.count?<div className="donut-wrap">
            <div className="donut"><ResponsiveContainer width="100%" height={192}><PieChart>
              <Pie isAnimationActive={false} data={data.stages.filter((x:Row)=>x.n)} dataKey="n" nameKey="label" innerRadius="64%" outerRadius="91%" paddingAngle={2} stroke="none">
                {data.stages.filter((x:Row)=>x.n).map((d:Row)=><Cell key={d.id} fill={d.color}/>)}
              </Pie><Tooltip/>
            </PieChart></ResponsiveContainer><span><strong>{fmt(data.count)}</strong>Dòng mua sắm</span></div>
            <ul className="chart-legend">{data.stages.map((item:Row)=><li key={item.id}><i style={{background:item.color}}/><span>{item.label}</span><b>{item.n}</b></li>)}</ul>
          </div>:<Empty>Chưa có dữ liệu mua sắm trong phạm vi chọn.</Empty>}
        </section>
        <section className="panel chart-panel">
          <h2><BarChart3 size={17}/> Giá trị ký hợp đồng · {period.year||now.year}<select className="chart-period" aria-label="Kỳ thống kê giá trị hợp đồng" value={interval} onChange={e=>setInterval(e.target.value)}><option value="month">Tháng</option><option value="quarter">Quý</option><option value="year">Năm</option></select></h2>
          {trend.length?<><div className="chart-key"><span><i/>Giá trị đã nhập (tỷ VNĐ)</span><span><i/>Số hợp đồng</span></div>
            <ResponsiveContainer width="100%" height={206}><ComposedChart data={trend} margin={{left:0,right:0,top:8,bottom:3}}>
              <CartesianGrid vertical={false} stroke="#e6edf5"/><XAxis dataKey="label" tickLine={false} axisLine={false}/><YAxis width={38} tickLine={false} axisLine={false} yAxisId="amount"/><YAxis width={35} tickLine={false} axisLine={false} allowDecimals={false} orientation="right" yAxisId="contracts"/>
              <Tooltip/><Bar isAnimationActive={false} yAxisId="amount" dataKey="amount" name="Tỷ VNĐ" fill="#2587e3" radius={[5,5,0,0]}/><Line isAnimationActive={false} yAxisId="contracts" dataKey="contracts" name="Số HĐ" stroke="#149569" strokeWidth={2}/>
            </ComposedChart></ResponsiveContainer>
            {!trend.some((x:Row)=>x.amount!=null)&&<p className="muted chart-foot">Chưa có giá trị hợp đồng được nhập.</p>}
          </>:<Empty>Chưa có hợp đồng có ngày ký trong năm này.</Empty>}
        </section>
        <section className="panel chart-panel attention">
          <h2><Bell size={17}/> Việc cần theo dõi</h2>
          {data.history?<Empty>Cảnh báo hiển thị ở chế độ hiện trạng.</Empty>:data.alerts.length?<ul className="alert-list">
            {data.alerts.slice(0,5).map((x:Row,i:number)=><li key={x.part_id+x.kind+i}><i className={x.kind}/><a href={'#order/'+x.part_id}><strong>{alertLabels[x.kind]} · {x.number}</strong><small>{x.title}</small></a><time>{formatDate(x.due)}</time></li>)}
          </ul>:<Empty>Chưa có cảnh báo trong phạm vi của bạn.</Empty>}
        </section>
      </div>
      <section className="panel">
        <div className="panel-head"><h2><ListPlus size={17}/> {data.history?'Đơn hàng có báo cáo tuần':'Đơn hàng cập nhật gần đây'}</h2>
          <a className="btn subtle" href={data.history?'#weekly?'+params(period):'#orders'}>Xem danh sách <ArrowRight size={15}/></a></div>
        <Table head={['Số ĐH','Mã KT','Tên đơn hàng','Người thực hiện','KH/PS','Giai đoạn','Báo cáo tuần','Dự kiến giao']} empty={!data.latest.length}>
          {data.latest.map((row:Row)=><tr key={row.id}><td><a href={'#order/'+row.id} className="row-link">{row.order_no||row.request_no||'Mở đơn'}</a></td><td>{row.tech_code||'—'}</td><td className="title-cell">{row.title}</td><td>{row.owner}</td><td>{row.plan||'—'}</td><td><Stage value={row.stage_id}/></td><td>{row.latest_week||((row.week&&'Tuần '+row.week)||'—')}</td><td>{formatDate(row.contract_expected||row.expected_on)}</td></tr>)}
        </Table>
      </section>
      <div className="dashboard-bottom">
        <section className="panel chart-panel"><h2><Activity size={17}/> Theo người thực hiện</h2>{data.owners.length?<div className="owner-bars">{data.owners.slice(0,12).map((x:Row)=><div key={x.label}><span>{x.label}</span><progress value={x.n} max={data.owners[0].n}/><b>{x.n}</b></div>)}</div>:<Empty/>}</section>
        <section className="panel chart-panel"><h2><Layers3 size={17}/> Kế hoạch và phát sinh</h2>{data.plans.length?<div className="owner-bars">{data.plans.map((x:Row)=><div key={x.label}><span>{x.label==='KH'?'Kế hoạch':x.label==='PS'?'Phát sinh':x.label}</span><progress value={x.n} max={data.count}/><b>{x.n}</b></div>)}</div>:<Empty/>}</section>
        <section className="panel chart-panel"><h2><Truck size={17}/> Giao hàng và hợp đồng</h2>{data.history?<Empty/>:<div className="owner-bars">{['pending','unscheduled','acceptance','payment'].map(key=><div key={key}><span>{alertLabels[key]}</span><progress value={data.alert_totals.find((x:Row)=>x.label===key)?.n||0} max={Math.max(data.count,1)}/><b>{data.alert_totals.find((x:Row)=>x.label===key)?.n||0}</b></div>)}</div>}</section>
      </div>
    </>}</Load>
  </>
}
