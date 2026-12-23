import {useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {AlertCircle,ArrowDownToLine,ChevronLeft,ChevronRight,FileSpreadsheet,FolderOpen,LoaderCircle,X} from 'lucide-react'
import {stageName,STAGES} from '../shared/model'

export type Row=Record<string,any>
export type Filters=Record<string,string>
export type Person={id:string;username:string;name:string;role:'ADMIN'|'USER';must_change:number;can_email:number;email:string|null}
export type Options={owners:Row[];stages:Row[];suppliers:Row[];departments:Row[];entries:Row[];settings:Record<string,string>}
export const emptyOptions:Options={owners:[],stages:[],suppliers:[],departments:[],entries:[],settings:{}}
export const formatDate=(d:unknown)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}/.test(d)?d.slice(0,10).split('-').reverse().join('/'):d?String(d):'—'
export const formatDateTime=(d:unknown)=>typeof d==='string'&&d.includes(':')?new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(d.includes('T')?d:d.replace(' ','T')+'Z')):formatDate(d)
export const fmt=(n:number)=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2}).format(n)
export const params=(obj:Record<string,unknown>)=>new URLSearchParams(Object.entries(obj).filter(([,x])=>x!=null&&x!=='').map(([k,x])=>[k,String(x)])).toString()
export async function api<T=any>(path:string,init?:RequestInit):Promise<T> {
  const r=await fetch('/api'+path,{...init,credentials:'same-origin'})
  const data=await r.json().catch(()=>({error:'Máy chủ trả về dữ liệu không hợp lệ.'}))
  if(r.status===401&&!path.startsWith('/auth/')) window.dispatchEvent(new Event('session-expired'))
  if(!r.ok) throw Object.assign(new Error((data as {error?:string}).error||'Không thực hiện được yêu cầu.'),{status:r.status})
  return data as T
}
export const send=<T=any>(path:string,data?:unknown,method='POST')=>api<T>(path,{method,...(data!==undefined?{body:JSON.stringify(data),headers:{'Content-Type':'application/json'}}:{})})
export const err=(e:unknown)=>e instanceof Error?e.message:'Không thực hiện được yêu cầu.'
export function useLoad<T>(path:string,version=0) {
  const [data,set]=useState<T|null>(null),[error,setError]=useState(''),[loading,busy]=useState(true)
  useEffect(()=>{
    let live=true
    if(!path) {set(null);setError('');busy(false);return}
    const controller=new AbortController()
    busy(true);setError('')
    api<T>(path,{signal:controller.signal}).then(x=>{if(live)set(x)}).catch(e=>{if(live)setError(err(e))}).finally(()=>{if(live)busy(false)})
    return ()=>{live=false;controller.abort()}
  },[path,version])
  return {data,error,loading}
}
export function ErrorLine({text}:{text:string}) {
  return text?<div className="message error" role="alert"><AlertCircle size={17}/><span>{text}</span></div>:null
}
export function Empty({children='Chưa có dữ liệu phù hợp.'}:{children?:ReactNode}) {
  return <div className="empty"><FolderOpen size={30} strokeWidth={1.5}/><p>{children}</p></div>
}
export function Load({loading,error,children}:{loading:boolean;error:string;children:ReactNode}) {
  if(error) return <ErrorLine text={error}/>
  return loading?<div className="loading" role="status"><LoaderCircle className="spin" size={18}/> Đang tải dữ liệu</div>:<>{children}</>
}
export function Header({title,description,actions}:{title:string;description?:string;actions?:ReactNode}) {
  return <div className="page-heading"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div><div className="actions">{actions}</div></div>
}
export function Stage({value}:{value:unknown}) {
  const group=STAGES.find(([id])=>id===Number(value))
  const color=group?.[2]||'#66758a'
  return <span className="stage" style={{color,backgroundColor:color+'17'}}><i style={{backgroundColor:color}}/>{stageName(value)}</span>
}
export function Download({kind,format='xlsx',filters={},children}:{kind:string;format?:string;filters?:Record<string,unknown>;children?:ReactNode}) {
  return <a className={'btn '+(format==='xlsx'?'xlsx':'outline')} href={'/api/export/'+kind+'/'+format+'?'+params(filters)} download>
    {format==='xlsx'?<FileSpreadsheet size={16}/>:<ArrowDownToLine size={16}/>}
    {children||(format==='xlsx'?'Xuất Excel':'Xuất PDF')}
  </a>
}
export function Pager({page,total,limit,onPage}:{page:number;total:number;limit:number;onPage:(n:number)=>void}) {
  const pages=Math.max(1,Math.ceil(total/limit))
  return <div className="pager"><span>{total?Math.min((page-1)*limit+1,total):0}–{Math.min(page*limit,total)} / {fmt(total)} dòng</span>
    <div><button type="button" className="btn icon outline" aria-label="Trang trước" disabled={page<=1} onClick={()=>onPage(page-1)}><ChevronLeft size={17}/></button>
    <span>Trang {page} / {pages}</span><button type="button" className="btn icon outline" aria-label="Trang sau" disabled={page>=pages} onClick={()=>onPage(page+1)}><ChevronRight size={17}/></button></div></div>
}
export type FieldDef={key:string;label:string;kind?:string;required?:boolean;choices?:[string,string][];wide?:boolean; hint?:string}
export function Fields({fields,value,change}:{fields:FieldDef[];value:Row;change:(key:string,value:string)=>void}) {
  return <div className="form-grid">{fields.map(f=><label key={f.key} className={f.wide?'wide':''}>
    <span>{f.label}{f.required&&<b className="required"> *</b>}</span>
    {f.choices?<select name={f.key} value={value[f.key]??''} required={f.required} onChange={e=>change(f.key,e.target.value)}>
      <option value="">Chọn</option>{f.choices.map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select>:f.kind==='textarea'?<textarea name={f.key} required={f.required} value={value[f.key]??''} rows={3} onChange={e=>change(f.key,e.target.value)}/>:
    <input name={f.key} type={f.kind||'text'} required={f.required} value={value[f.key]??''} onChange={e=>change(f.key,e.target.value)}/>}
    {f.hint&&<small>{f.hint}</small>}
  </label>)}</div>
}
export function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  useEffect(()=>{
    const former=document.activeElement as HTMLElement|null
    const handler=(e:KeyboardEvent)=>{
      if(e.key==='Escape') close()
      if(e.key==='Tab') {
        const nodes=Array.from(document.querySelectorAll<HTMLElement>('.modal button:not(:disabled),.modal input:not(:disabled),.modal select,.modal textarea,.modal a[href]'))
        const first=nodes[0],last=nodes.at(-1)
        if(e.shiftKey&&document.activeElement===first) {e.preventDefault();last?.focus()}
        else if(!e.shiftKey&&document.activeElement===last) {e.preventDefault();first?.focus()}
      }
    }
    document.addEventListener('keydown',handler)
    const first=document.querySelector<HTMLElement>('.modal input,.modal button')
    first?.focus()
    return ()=>{document.removeEventListener('keydown',handler);former?.focus()}
  },[])
  return <div className="modal-cover"><section className="modal" role="dialog" aria-modal="true" aria-label={title}>
    <header><h2>{title}</h2><button type="button" className="btn icon outline" aria-label="Đóng" onClick={close}><X size={18}/></button></header>{children}
  </section></div>
}
export function Editor({title,initial,fields,close,save,button='Lưu',extra}:{title:string;initial:Row;fields:FieldDef[];close:()=>void;save:(value:Row)=>Promise<void>;button?:string;extra?:ReactNode}) {
  const [values,set]=useState(initial),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setError('')
    try {await save(values)} catch(e){setError(err(e))} finally {setBusy(false)}
  }
  return <Modal title={title} close={()=>{if(!busy)close()}}><form className="modal-content" onSubmit={submit}>
    <ErrorLine text={error}/><Fields fields={fields} value={values} change={(k,v)=>set(old=>({...old,[k]:v}))}/>{extra}
    <div className="actions modal-actions"><button className="btn outline" type="button" disabled={busy} onClick={close}>Hủy</button><button className="btn primary" disabled={busy}>{busy?'Đang lưu…':button}</button></div>
  </form></Modal>
}
export function Table({head,children,empty}:{head:ReactNode[];children:ReactNode;empty?:boolean}) {
  return empty?<Empty/>:<div className="table-scroll" tabIndex={0}><table><thead><tr>{head.map((x,i)=><th key={i}>{x}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export const optionsFor=(o:Options,kind:string)=>o.entries.filter(x=>x.category===kind&&x.active).map(x=>[String(x.id),x.code+' · '+x.name] as [string,string])
export const choices=(items:Row[],name='name'): [string,string][]=>items.map(x=>[String(x.id),String(x[name])+(x.active===0?' (khóa)':'')])
export const stageChoices=(o:Options,previous?:number):[string,string][]=>o.stages.filter(s=>s.active||s.id===previous).map(s=>[String(s.id),s.id+'. '+s.name])
