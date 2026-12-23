import {useState,type FormEvent} from 'react'
import {ExternalLink,Mail,ShieldCheck,Unplug} from 'lucide-react'
import {reportingWeek} from '../shared/model'
import {type Filters,type Options,type Row,Empty,ErrorLine,Fields,Header,Load,Table,err,formatDateTime,send,useLoad} from './ui'

const outcomes:Record<string,string>={ACCEPTED:'Microsoft Graph đã tiếp nhận',FAILED:'Microsoft Graph từ chối',UNKNOWN:'Chưa xác định, kiểm tra thư đã gửi',PENDING:'Đang xử lý hoặc chưa xác định'}
export function Outlook({initial,options}:{initial:Filters;options:Options}) {
  const now=reportingWeek(),[rev,refresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[info,setInfo]=useState(''),[requestId,setRequestId]=useState(crypto.randomUUID()),[locked,setLocked]=useState(false)
  const [form,set]=useState<Row>({kind:initial.kind||'weekly',to:'',cc:'',bcc:'',subject:'Báo cáo tình hình thực hiện đơn hàng',message:'Kính gửi anh/chị,\n\nGửi anh/chị báo cáo tình hình thực hiện đơn hàng mua sắm.\n\nTrân trọng.',format:'xlsx',
    owner:initial.owner||'',stage:initial.stage||'',q:initial.q||'',year:initial.year||now.year,week:initial.week||now.week,plan:initial.plan||'',tech:initial.tech||'',supplier:initial.supplier||'',contract:initial.contract||'',delivery:initial.delivery||'',from:initial.from||'',to_date:initial.to||'',order_type:initial.order_type||'',material:initial.material||''})
  const result=useLoad<Row>('/outlook',rev)
  const status=new URLSearchParams(location.search).get('outlook')
  const change=(k:string,v:string)=>{set(x=>({...x,[k]:v}));setLocked(false);setRequestId(crypto.randomUUID())}
  const run=async(fn:()=>Promise<void>)=>{
    setError('');setInfo('');setBusy(true)
    try {await fn()}catch(e){setError(err(e))}finally{setBusy(false)}
  }
  const submit=(e:FormEvent)=>{
    e.preventDefault()
    if(!window.confirm('Xác nhận gửi báo cáo qua Outlook đến '+form.to+'?')) return
    void run(async()=>{
      const {kind,to,cc,bcc,subject,message,format,to_date,...filters}=form
      const res=await send('/outlook/send',{kind,to,cc,bcc,subject,message,format,filters:{...filters,to:to_date},request_id:requestId,confirm:true})
      setInfo(outcomes[res.outcome]||res.outcome);setLocked(true);refresh(x=>x+1)
    })
  }
  return <>
    <Header title="Gửi email qua Outlook" description="Kết nối hộp thư Microsoft và gửi báo cáo theo quyền truy cập."/>
    <ErrorLine text={error}/>{info&&<div className="message success" role="status">{info}</div>}
    {status&&<div className={'message '+(status==='connected'?'success':'error')}>{status==='connected'?'Đã kết nối tài khoản Microsoft.':'Chưa kết nối được tài khoản Microsoft. Kiểm tra quyền hoặc thời hạn kết nối.'}</div>}
    <Load loading={result.loading} error={result.error}>{result.data&&<>
      <section className="panel detail-panel"><div className="panel-head"><h2><ShieldCheck size={17}/> Kết nối Microsoft Entra ID</h2>
        {result.data.configured&&<div className="actions">
          {!result.data.mailbox?<button className="btn primary" disabled={busy} onClick={()=>void run(async()=>{const data=await send('/outlook/connect',{});location.assign(data.url)})}><ExternalLink size={15}/> Kết nối Microsoft</button>:<>
            <button className="btn outline" disabled={busy} onClick={()=>void run(async()=>{const r=await send('/outlook/test',{});setInfo('Đã xác minh hộp thư '+r.mailbox)})}>Kiểm tra kết nối</button>
            <button className="btn outline" disabled={busy} onClick={()=>void run(async()=>{await send('/outlook/connection',undefined,'DELETE');refresh(x=>x+1)})}><Unplug size={15}/> Ngắt kết nối</button>
          </>}
        </div>}</div>
        <div className="pad-side">
          {result.data.configured?<p>Người gửi <strong>{result.data.mailbox||'Chưa kết nối'}</strong></p>:
            <div className="message">Quản trị viên cần đăng ký ứng dụng Web trên Microsoft Entra ID, đặt URI chuyển hướng <code>{location.origin}/api/outlook/callback</code>, cấp quyền Microsoft Graph delegated User.Read, Mail.Send và cấu hình biến Worker theo hướng dẫn triển khai.</div>}
        </div>
      </section>
      {result.data.mailbox&&result.data.configured&&<section className="panel detail-panel"><div className="panel-head"><h2><Mail size={17}/> Soạn báo cáo</h2></div><form className="pad-side form-stack" onSubmit={submit}>
        <Fields value={form} change={change} fields={[
          {key:'to',label:'Người nhận',required:true,hint:'Phân cách nhiều địa chỉ bằng dấu phẩy.'},{key:'cc',label:'CC'},{key:'bcc',label:'BCC'},
          {key:'subject',label:'Tiêu đề',required:true},{key:'message',label:'Nội dung',kind:'textarea',wide:true,required:true},
          {key:'kind',label:'Báo cáo',choices:[['weekly','Báo cáo tuần'],['orders','Tổng hợp đơn hàng'],['contracts','Hợp đồng'],['overdue','Đơn hàng chậm']],required:true},
          {key:'format',label:'Đính kèm',choices:[['none','Không đính kèm'],['xlsx','Excel'],['pdf','PDF'],['both','Excel và PDF']],required:true},
          {key:'owner',label:'Người thực hiện',choices:options.owners.map(x=>[x.id,x.name])},
          {key:'stage',label:'Giai đoạn',choices:options.stages.map(x=>[String(x.id),x.name])},{key:'q',label:'Từ khóa lọc'},
          ...(form.kind==='weekly'?[{key:'year',label:'Năm',kind:'number',required:true},{key:'week',label:'Tuần',kind:'number',required:true}]:[])
        ]}/>
        <button className="btn primary" disabled={busy||locked}><Mail size={16}/> Gửi báo cáo</button>
      </form></section>}
      <section className="panel detail-panel"><div className="panel-head"><h2>Lịch sử gửi</h2></div>
        <Table head={['Thời điểm','Tiêu đề','Kết quả']} empty={!result.data.history.length}>{result.data.history.map((x:Row)=><tr key={x.id}><td>{formatDateTime(x.created_at)}</td><td>{x.subject}</td><td>{outcomes[x.outcome]||x.outcome}</td></tr>)}</Table>
      </section>
    </>}</Load>
  </>
}
