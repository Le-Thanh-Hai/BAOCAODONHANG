import {Hono} from 'hono'
import {localDate,STAGES,weekRange} from '../shared/model'
import {type Bindings,type Ctx,type RecordData,type Value,audit,date,fail,json,one,prep,required,rows,scope,selectedWeek,str,uid} from './core'
import {getPart,orderSelect,orderWhere,withOrderGuard} from './orders'

export const reports=new Hono<Bindings>()
const LIMIT=2000
export function weekInsert(c:Ctx,id:string,year:number,week:number,progress:string,b:RecordData={}) {
  const reportId=uid(),itemId=uid(),actor=c.get('actor').id
  const snapshotSql=`json_object('id',p.id,'order_id',p.order_id,'tech_code',p.tech_code,'request_no',p.request_no,'order_no',p.order_no,
    'title',p.title,'part_no',p.part_no,'part_name',p.part_name,'owner',u.name,'owner_id',p.owner_id,'plan',pl.code,
    'stage_id',p.stage_id,'note',p.note,'contract_number',(SELECT group_concat(number,' | ') FROM contracts WHERE part_id=p.id AND deleted_at IS NULL),
    'signed_on',(SELECT min(signed_on) FROM contracts WHERE part_id=p.id AND deleted_at IS NULL),
    'delivery_terms',(SELECT group_concat(delivery_terms,' | ') FROM contracts WHERE part_id=p.id AND deleted_at IS NULL))`
  const statements=[
    prep(c,'INSERT INTO weekly_reports(id,year,week,created_by) VALUES (?,?,?,?) ON CONFLICT(year,week) DO NOTHING',reportId,year,week,actor),
    prep(c,`INSERT INTO weekly_report_items(id,report_id,part_id,revision,stage_id,snapshot,progress,obstacles,delay_reason,action_plan,expected_on,created_by)
     SELECT ?,r.id,p.id,1+coalesce((SELECT max(i.revision) FROM weekly_report_items i WHERE i.report_id=r.id AND i.part_id=p.id),0),p.stage_id,
     ${snapshotSql},?,?,?,?,?,? FROM order_parts p JOIN users u ON u.id=p.owner_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
     JOIN weekly_reports r ON r.year=? AND r.week=? WHERE p.id=? AND p.deleted_at IS NULL`,
      itemId,progress,str(b.obstacles,4000),str(b.delay_reason,4000),str(b.action_plan,4000),date(b.expected_on),actor,year,week,id),
    audit(c,'WEEKLY_REVISION','order',id,null,{year,week,item_id:itemId})
  ]
  return {itemId,statements}
}
export async function weeklyRows(c:Ctx,input:RecordData) {
  const {year,week}=selectedWeek(input.year,input.week)
  const [visible,values]=scope(c)
  const q=str(input.q,180),owner=str(input.owner,100),stage=str(input.stage,20)
  const result=await rows<RecordData&{snapshot:string}>(c,`SELECT i.*,u.name editor,p.deleted_at archived_at FROM weekly_report_items i
    JOIN weekly_reports r ON r.id=i.report_id JOIN order_parts p ON p.id=i.part_id JOIN users u ON u.id=i.created_by
    WHERE r.year=? AND r.week=? AND ${visible}
    AND i.revision=(SELECT max(j.revision) FROM weekly_report_items j WHERE j.part_id=i.part_id AND j.report_id=i.report_id)
    AND (? IS NULL OR p.owner_id=?) AND (? IS NULL OR i.stage_id=CAST(? AS INTEGER))
    AND (? IS NULL OR instr(lower(json_extract(i.snapshot,'$.title')||' '||coalesce(json_extract(i.snapshot,'$.order_no'),'')||' '||coalesce(json_extract(i.snapshot,'$.tech_code'),'')),lower(?))>0)
    ORDER BY json_extract(i.snapshot,'$.order_no'),p.rowid LIMIT ?`,year,week,...values,owner,owner,stage,stage,q,q,LIMIT+1)
  if(result.length>LIMIT) return fail(400,'Hãy lọc báo cáo xuống tối đa 2.000 dòng.')
  return result.map(({snapshot,...item})=>({...JSON.parse(snapshot),...item,report_item_id:item.id,id:item.part_id,year,week}))
}
reports.get('/weekly',async c=>{
  const query=c.req.query()
  const {year,week}=selectedWeek(query.year,query.week)
  const primary=weeklyRows(c,{...query,year,week})
  const comparison=query.compare_week?weeklyRows(c,{...query,year:query.compare_year,week:query.compare_week}):Promise.resolve([])
  const [items,previous]=await Promise.all([primary,comparison])
  return c.json({year,week,range:weekRange(year,week),items,previous})
})
reports.post('/orders/:id/weekly',async c=>{
  const part=await getPart(c,c.req.param('id')),body=await json(c,50000)
  const {year,week}=selectedWeek(body.year,body.week)
  const result=weekInsert(c,part.id,year,week,required(body.progress,8000),body)
  await c.env.DB.batch(withOrderGuard(c,part,result.statements))
  return c.json({id:result.itemId},201)
})
export async function currentRows(c:Ctx,input:RecordData) {
  const filter=orderWhere(c,input)
  const result=await rows(c,orderSelect+' WHERE '+filter.where+' ORDER BY p.order_no,p.rowid LIMIT ?',...filter.values,LIMIT+1)
  if(result.length>LIMIT) return fail(400,'Hãy lọc báo cáo xuống tối đa 2.000 dòng.')
  return result
}
export async function contractRows(c:Ctx,input:RecordData={}) {
  const filter=orderWhere(c,input)
  const result=await rows(c,`SELECT ct.*,p.order_no,p.title,p.id part_id,p.stage_id,u.name owner,s.name supplier,s.code supplier_code,
    (SELECT count(*) FROM deliveries d WHERE d.contract_id=ct.id AND d.deleted_at IS NULL) installments,
    (SELECT count(*) FROM deliveries d WHERE d.contract_id=ct.id AND d.deleted_at IS NULL AND d.delivered_on IS NULL) open_installments
    FROM contracts ct JOIN order_parts p ON p.id=ct.part_id JOIN users u ON u.id=p.owner_id
    LEFT JOIN suppliers s ON s.id=ct.supplier_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
    WHERE ct.deleted_at IS NULL AND ${filter.where}
    AND (? IS NULL OR ct.supplier_id=?) AND (? IS NULL OR instr(lower(ct.number),lower(?))>0)
    ORDER BY coalesce(ct.expected_on,'9999-01-01'),ct.number LIMIT ?`,...filter.values,
    str(input.supplier,100),str(input.supplier,100),str(input.contract,150),str(input.contract,150),LIMIT+1)
  if(result.length>LIMIT) return fail(400,'Hãy lọc báo cáo xuống tối đa 2.000 hợp đồng.')
  return result
}
reports.get('/contracts',async c=>c.json(await contractRows(c,c.req.query())))

reports.get('/dashboard',async c=>{
  const q=c.req.query()
  const history=q.week?await weeklyRows(c,q):null
  const filter=orderWhere(c,q)
  const currentBase=' FROM order_parts p JOIN users u ON u.id=p.owner_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type WHERE '+filter.where
  const [count,stageCounts,owners,plans,latest,alertSettings,monthly]=await Promise.all([
    history?Promise.resolve({n:history.length,headers:new Set(history.map(x=>x.order_id||x.order_no||x.id)).size}):one<{n:number;headers:number}>(c,'SELECT count(*) n,count(DISTINCT p.order_id) headers'+currentBase,...filter.values),
    history?Promise.resolve(group(history,x=>String(x.stage_id))):rows<{label:string;n:number}>(c,'SELECT cast(p.stage_id AS TEXT) label,count(*) n'+currentBase+' GROUP BY p.stage_id',...filter.values),
    history?Promise.resolve(group(history,x=>String(x.owner))):rows<{label:string;n:number}>(c,'SELECT u.name label,count(*) n'+currentBase+' GROUP BY u.id,u.name ORDER BY n DESC',...filter.values),
    history?Promise.resolve(group(history,x=>String(x.plan||'—'))):rows<{label:string;n:number}>(c,"SELECT coalesce(pl.code,'—') label,count(*) n"+currentBase+' GROUP BY pl.code',...filter.values),
    history?Promise.resolve(history.slice(0,8)):rows(c,orderSelect+' WHERE '+filter.where+' ORDER BY p.updated_at DESC,p.rowid DESC LIMIT 8',...filter.values),
    one<{value:string}>(c,"SELECT value FROM system_settings WHERE key='warn_days'"),
    rows(c,`SELECT substr(ct.signed_on,1,7) month,count(*) contracts,count(ct.value_vnd) valued,
      sum(ct.value_vnd) value FROM contracts ct JOIN order_parts p ON p.id=ct.part_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
      WHERE ct.deleted_at IS NULL AND ct.signed_on IS NOT NULL AND ${filter.where}
      AND substr(ct.signed_on,1,4)=? GROUP BY month ORDER BY month`,...filter.values,
      String(q.year?selectedWeek(q.year,q.week).year:Number(localDate().slice(0,4))))
  ])
  const warn=Number(alertSettings?.value||7)
  const today=localDate(),close=new Date(Date.parse(today)+warn*86400000).toISOString().slice(0,10)
  const alerts=history?[]:await rows(c,`WITH schedule AS (
    SELECT c.id contract_id,p.id part_id,c.number,p.title,c.expected_on due,c.delivered_on received
    FROM contracts c JOIN order_parts p ON p.id=c.part_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
    WHERE c.deleted_at IS NULL AND p.stage_id NOT IN (7,10) AND ${filter.where}
      AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.contract_id=c.id AND d.deleted_at IS NULL)
    UNION ALL
    SELECT c.id,p.id,c.number,p.title,d.expected_on,d.delivered_on
    FROM deliveries d JOIN contracts c ON c.id=d.contract_id JOIN order_parts p ON p.id=c.part_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
    WHERE c.deleted_at IS NULL AND d.deleted_at IS NULL AND p.stage_id NOT IN (7,10) AND ${filter.where}
  ), findings AS (
    SELECT part_id,number,title,min(due) due,CASE WHEN due<? THEN 'overdue' WHEN due<=? THEN 'upcoming' WHEN due IS NULL THEN 'unscheduled' ELSE 'pending' END kind
    FROM schedule WHERE received IS NULL GROUP BY part_id,number,title,kind
    UNION ALL
    SELECT p.id,c.number,p.title,c.delivered_on,'acceptance' FROM contracts c JOIN order_parts p ON p.id=c.part_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
    WHERE c.deleted_at IS NULL AND p.stage_id NOT IN (7,10) AND ${filter.where} AND c.acceptance='PENDING'
     AND EXISTS(SELECT 1 FROM schedule s WHERE s.contract_id=c.id AND s.received IS NOT NULL)
     AND NOT EXISTS(SELECT 1 FROM schedule s WHERE s.contract_id=c.id AND s.received IS NULL)
    UNION ALL
    SELECT p.id,c.number,p.title,c.delivered_on,'payment' FROM contracts c JOIN order_parts p ON p.id=c.part_id LEFT JOIN catalog_entries pl ON pl.id=p.plan_type
    WHERE c.deleted_at IS NULL AND p.stage_id NOT IN (7,10) AND ${filter.where} AND c.acceptance='ACCEPTED' AND c.payment!='PAID'
  ) SELECT DISTINCT * FROM findings ORDER BY CASE kind WHEN 'overdue' THEN 1 WHEN 'upcoming' THEN 2 WHEN 'acceptance' THEN 3 WHEN 'payment' THEN 4 ELSE 5 END,due LIMIT 5000`,
    ...filter.values,...filter.values,today,close,...filter.values,...filter.values)
  return c.json({
    count:count?.n??0,order_count:count?.headers??0,stages:STAGES.map(([id,label,color])=>({id,label,color,n:stageCounts.find(x=>Number(x.label)===id)?.n??0})),
    owners,plans,latest,monthly,alerts,warn_days:warn,history:!!history,
    alert_totals:group(alerts,x=>String(x.kind)),alert_capped:alerts.length===5000
  })
})
function group<T>(items:T[],key:(item:T)=>string) {
  const counts=new Map<string,number>()
  for(const item of items) {const label=key(item);counts.set(label,(counts.get(label)??0)+1)}
  return [...counts].map(([label,n])=>({label,n})).sort((a,b)=>b.n-a.n)
}
