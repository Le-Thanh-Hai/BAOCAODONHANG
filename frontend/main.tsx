import {useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,ArrowRight,BarChart3,Bell,BookOpen,CalendarDays,ChevronDown,ClipboardList,Database,FileSpreadsheet,FlaskConical,House,KeyRound,LifeBuoy,LogOut,Mail,Menu,Settings2,ShieldCheck,Truck,Users,X} from 'lucide-react'
import {Dashboard} from './dashboard'
import {OrderDetail,OrderList} from './orders'
import {Reports,Weekly} from './reports'
import {Audit,Catalogs,Excel,Guide,Members,Settings,Suppliers} from './administration'
import {Outlook} from './outlook'
import {type Filters,type Options,type Person,ErrorLine,Fields,Empty,Load,Modal,api,emptyOptions,err,formatDateTime,send,useLoad} from './ui'
import './styles.css'

const navigation=[
  {title:'MUA SẮM',links:[
    ['dashboard','Tổng quan',House],['orders','Danh sách YCMS / Đơn hàng',ClipboardList],['progress','Theo dõi tiến độ',Activity],
    ['weekly','Báo cáo tuần',CalendarDays],['contracts','Hợp đồng & giao hàng',Truck],['suppliers','Nhà cung cấp',Users]
  ]},
  {title:'BÁO CÁO VÀ DỮ LIỆU',links:[
    ['reports','Báo cáo tổng hợp',BarChart3],['excel','Import / Export Excel',FileSpreadsheet],['outlook','Gửi email Outlook',Mail]
  ]},
  {title:'QUẢN TRỊ',links:[
    ['audit','Audit & Nhật ký',ShieldCheck],['catalogs','Danh mục',Database],['members','Quản lý thành viên',Users],['settings','Cấu hình hệ thống',Settings2]
  ]}
] as const
const adminRoutes=new Set(['audit','catalogs','members','settings'])
function current() {
  const [path,search]=location.hash.replace(/^#/,'').split('?')
  return {path:path||'dashboard',filters:Object.fromEntries(new URLSearchParams(search)) as Filters}
}
function Brand({settings,larger=false}:{settings?:Record<string,string>;larger?:boolean}) {
  return <div className={'brand '+(larger?'brand-large':'')}><span className="brand-icon">{settings?.logo_image?<img src={'/api/settings/logo?'+encodeURIComponent(settings.logo_image)} alt=""/>:settings?.logo?<b>{settings.logo}</b>:<FlaskConical size={larger?28:22} strokeWidth={2}/>}</span>
    <span><strong>{settings?.organization||'Nhà máy Hóa chất'}</strong><small>Quản lý đơn hàng mua sắm</small></span></div>
}
function Password({done,mandatory=false}:{done:()=>Promise<void>;mandatory?:boolean}) {
  const [values,set]=useState({current:'',password:'',again:''}),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const update=(key:string,value:string)=>set(x=>({...x,[key]:value}))
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('')
    if(values.password!==values.again){setError('Hai mật khẩu mới chưa trùng khớp.');return}
    setBusy(true)
    try {await send('/auth/password',values);await done()}
    catch(e){setError(err(e))} finally{setBusy(false)}
  }
  return <form className={mandatory?'auth-form':'modal-content'} onSubmit={submit}><ErrorLine text={error}/>
    <label>Mật khẩu {mandatory?'tạm thời':'hiện tại'}<input type="password" autoComplete="current-password" value={values.current} required onChange={e=>update('current',e.target.value)}/></label>
    <label>Mật khẩu mới<input type="password" autoComplete="new-password" value={values.password} required minLength={10} onChange={e=>update('password',e.target.value)}/>
      <small>Tối thiểu 10 ký tự, có chữ hoa, chữ thường và số.</small></label>
    <label>Nhập lại mật khẩu mới<input type="password" autoComplete="new-password" value={values.again} required onChange={e=>update('again',e.target.value)}/></label>
    <button className="btn primary" disabled={busy}>{busy?'Đang cập nhật…':'Đổi mật khẩu'} <ArrowRight size={17}/></button>
  </form>
}
function Login({actor,done,logout}:{actor:Person|null;done:()=>Promise<void>;logout:()=>Promise<void>}) {
  const [name,setName]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [code,setCode]=useState(''),[activated,setActivated]=useState(false)
  const setup=useLoad<{needs_setup:boolean;blocked:boolean}>(actor?'':'/auth/setup')
  const activate=async(e:FormEvent)=>{
    e.preventDefault();setError('');setBusy(true)
    try {
      await send('/auth/setup',{code:code.trim()})
      setCode('');setName('hien');setActivated(true)
    } catch(e){setError(err(e))} finally {setBusy(false)}
  }
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('');setBusy(true)
    try {await send('/auth/login',{username:name,password});setPassword('');await done()}
    catch(e){setError(err(e))} finally {setBusy(false)}
  }
  return <div className="auth-shell">
    <section className="auth-brand"><Brand larger/><div><h1>Quản lý đơn hàng<br/> mua sắm</h1><p>Theo dõi từ yêu cầu mua sắm, hợp đồng đến báo cáo tiến độ hàng tuần.</p></div><div className="auth-decoration" aria-hidden="true"/></section>
    <main className="auth-content">
      <div className="auth-card"><span className="auth-mark"><KeyRound size={23}/></span>
      {actor?.must_change?<><h2>Đổi mật khẩu lần đầu</h2><p>Tài khoản <strong>{actor.username}</strong> cần đặt mật khẩu mới trước khi truy cập.</p><Password done={done} mandatory/>
        <button className="btn subtle" onClick={()=>void logout()}>Đăng xuất</button></>:
        setup.loading&&!setup.data?<p>Đang kiểm tra trạng thái khởi tạo…</p>:
        setup.data?.needs_setup&&!activated?<><h2>Kích hoạt lần đầu</h2><p>Mở file danh mục tài khoản và lấy mã ở ô C5.</p>
          <form className="auth-form" onSubmit={activate}>
            <ErrorLine text={error}/>
            <label>Mã kích hoạt<input type="password" autoComplete="off" value={code} required onChange={e=>setCode(e.target.value)}/></label>
            <button className="btn primary" disabled={busy}>{busy?'Đang khởi tạo…':'Kích hoạt'} <ArrowRight size={17}/></button>
          </form></>:
        <><h2>Đăng nhập</h2><p>{activated?'Đã tạo 11 tài khoản. Đăng nhập bằng mật khẩu tạm trong file Excel.':'Sử dụng tài khoản được cấp để vào hệ thống.'}</p>
          <ErrorLine text={setup.data?.blocked?'D1 có lược đồ cần đối soát trước khi khởi tạo.':setup.error}/>
          <form className="auth-form" onSubmit={submit}>
          <ErrorLine text={error}/><label>Tên đăng nhập<input autoComplete="username" value={name} required onChange={e=>setName(e.target.value)}/></label>
          <label>Mật khẩu<input type="password" autoComplete="current-password" value={password} required onChange={e=>setPassword(e.target.value)}/></label>
          <button className="btn primary" disabled={busy}>{busy?'Đang xác thực…':'Đăng nhập'} <ArrowRight size={17}/></button>
        </form></>}
      </div>
    </main>
  </div>
}
function Sessions({close}:{close:()=>void}) {
  const [revision,refresh]=useState(0),[error,setError]=useState('')
  const load=useLoad<{current:number;created_at:string;expires_at:number}[]>('/auth/sessions',revision)
  return <Modal title="Phiên đăng nhập" close={close}><div className="modal-content">
    <ErrorLine text={error}/><Load loading={load.loading} error={load.error}><ul className="session-list">{load.data?.map((s,i)=><li key={i}><ShieldCheck size={17}/>{s.current?'Phiên hiện tại':'Phiên khác'} · {formatDateTime(s.created_at)}</li>)}</ul></Load>
    <button className="btn outline" onClick={async()=>{try {await send('/auth/sessions/revoke',{});refresh(x=>x+1)}catch(e){setError(err(e))}}}>Thu hồi các phiên khác</button>
  </div></Modal>
}
function Workspace({actor,reload,logout}:{actor:Person;reload:()=>Promise<void>;logout:()=>Promise<void>}) {
  const [route,setRoute]=useState(current),[mobile,setMobile]=useState(false),[account,setAccount]=useState(false),[modal,setModal]=useState(''),[revision,refresh]=useState(0)
  const choices=useLoad<Options>('/options',revision),options=choices.data??emptyOptions,changed=()=>refresh(v=>v+1)
  const {path,filters}=route,key=path.split('/')[0],admin=actor.role==='ADMIN',mail=admin||actor.can_email>0
  const isActive=(k:string)=>key===k||(k==='orders'&&key==='order')
  const allow=(k:string)=> (!adminRoutes.has(k)||admin)&&(k!=='outlook'||mail)
  useEffect(()=>{
    const hash=()=>{setRoute(current());setMobile(false);setAccount(false);window.scrollTo({top:0})}
    window.addEventListener('hashchange',hash)
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMobile(false);setAccount(false)}}
    window.addEventListener('keydown',esc)
    return ()=>{window.removeEventListener('hashchange',hash);window.removeEventListener('keydown',esc)}
  },[])
  const label=navigation.flatMap(x=>[...x.links]).find(([k])=>isActive(k))?.[1]||'Hướng dẫn sử dụng'
  let content:ReactNode
  if(!allow(key)) content=<ErrorLine text="Tài khoản chưa được cấp quyền truy cập mục này."/>
  else {
    switch(key) {
      case 'dashboard':content=<Dashboard options={options}/>;break
      case 'orders':case 'progress':content=<OrderList actor={actor} options={options} initial={filters} workflow={key==='progress'}/>;break
      case 'order':content=<OrderDetail id={path.split('/')[1]} actor={actor} options={options} initialTab={filters.tab}/>;break
      case 'weekly':content=<Weekly options={options} actor={actor} initial={filters}/>;break
      case 'contracts':case 'reports':content=<Reports options={options} actor={actor} initial={filters} contractOnly={key==='contracts'}/>;break
      case 'suppliers':content=<Suppliers actor={actor}/>;break
      case 'excel':content=<Excel actor={actor} initial={filters} changed={changed}/>;break
      case 'outlook':content=<Outlook initial={filters} options={options}/>;break
      case 'audit':content=<Audit/>;break
      case 'catalogs':content=<Catalogs options={options} changed={changed}/>;break
      case 'members':content=<Members options={options} changed={changed}/>;break
      case 'settings':content=<Settings options={options} changed={changed}/>;break
      case 'guide':content=<Guide/>;break
      default:content=<Empty>Không tìm thấy mục đang mở.</Empty>
    }
  }
  return <div className="app">
    {mobile&&<button className="nav-overlay" aria-label="Đóng menu" onClick={()=>setMobile(false)}/>}
    <aside className={'sidebar '+(mobile?'shown':'')}>
      <a href="#dashboard" className="brand-link"><Brand settings={options.settings}/></a><button className="mobile-close btn icon" aria-label="Đóng menu" onClick={()=>setMobile(false)}><X size={19}/></button>
      <nav aria-label="Menu chính">
        {navigation.map(group=>group.links.some(([k])=>allow(k))&&<div className="nav-group" key={group.title}><p>{group.title}</p>
          {group.links.filter(([k])=>allow(k)).map(([k,name,Icon])=><a className={isActive(k)?'active':''} aria-current={isActive(k)?'page':undefined} href={'#'+k} key={k}><Icon size={17}/><span>{name}</span></a>)}
        </div>)}
      </nav>
      <a className={'help-link '+(key==='guide'?'active':'')} href="#guide"><BookOpen size={17}/> Hướng dẫn sử dụng</a>
    </aside>
    <div className="work-area">
      <header className="topbar">
        <div className="top-left">
          <button className="btn icon outline mobile-menu" aria-label="Mở menu" onClick={()=>setMobile(true)}><Menu size={20}/></button>
          <div className="crumb"><a href="#dashboard" aria-label="Trang chủ"><House size={18}/></a><span>/</span><strong>{label}</strong></div>
        </div>
        <div className="top-right">
          <a className="btn icon bell" href="#dashboard" aria-label="Cảnh báo mua sắm"><Bell size={19}/></a>
          <div className="account-switch"><button className="account-toggle" aria-expanded={account} onClick={()=>setAccount(!account)}>
            <span className="avatar">{actor.name.split(/\s+/).slice(-2).map(x=>x[0]).join('')}</span>
            <span className="account-id"><strong>{actor.name}</strong><small>{admin?'Quản trị viên':'Nhân viên'}</small></span><ChevronDown size={15}/>
          </button>
          {account&&<div className="account-menu"><button onClick={()=>{setAccount(false);setModal('password')}}><KeyRound size={16}/> Đổi mật khẩu</button>
            <button onClick={()=>{setAccount(false);setModal('sessions')}}><ShieldCheck size={16}/> Phiên đăng nhập</button><button onClick={()=>void logout()}><LogOut size={16}/> Đăng xuất</button></div>}
          </div>
        </div>
      </header>
      <main className="main" id="main" key={location.hash}>
        <ErrorLine text={choices.error}/>{choices.loading&&!choices.data?<Load loading error="">{null}</Load>:content}
      </main>
      <footer><span>{options.settings.name||'Hệ thống quản lý đơn hàng mua sắm'}</span><a href="#guide"><LifeBuoy size={15}/> Hướng dẫn sử dụng</a></footer>
    </div>
    {modal==='password'&&<Modal title="Đổi mật khẩu" close={()=>setModal('')}><Password done={async()=>{await reload();setModal('')}}/></Modal>}
    {modal==='sessions'&&<Sessions close={()=>setModal('')}/>}
  </div>
}
function App(){
  const [actor,setActor]=useState<Person|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const reload=async()=>{setActor(await api<Person>('/auth/me'))}
  const logout=async()=>{try {await send('/auth/logout',{});setActor(null);location.hash=''}catch(e){setError(err(e))}}
  useEffect(()=>{
    const expired=()=>setActor(null)
    window.addEventListener('session-expired',expired)
    reload().catch(e=>{if(e.status!==401)setError(err(e))}).finally(()=>setLoading(false))
    return ()=>window.removeEventListener('session-expired',expired)
  },[])
  if(loading)return <Load loading error="">{null}</Load>
  return <><ErrorLine text={error}/>{!actor||actor.must_change?<Login actor={actor} done={reload} logout={logout}/>:<Workspace actor={actor} reload={reload} logout={logout}/>}</>
}

createRoot(document.getElementById('root')!).render(<App/>)
