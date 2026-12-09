import {CalendarDays,Inbox,CalendarClock,UserCheck} from 'lucide-react';
import {MetricCard,businessDate,offsetDate} from './ui/desktop';
import React,{useEffect,useState} from 'react';
import * as m from '../shared/leave';
import {Fields,message,type Field} from './personnel-form';
import {Action,api,choose,Grid,makeRequest,num,number,pick,Setup,str,when} from './leave-controls';

function nav(items:string[],current:string,select:(page:string)=>void){return <div className="personnel-tabs">{items.map(item=><button key={item} aria-current={current===item?'page':undefined} onClick={()=>select(item)}>{item}</button>)}</div>;}
export function LeaveMetrics({open}:{open:(page:string,status?:m.Filter['status'])=>void}){
 const [result,setResult]=useState<m.Result>(),[error,setError]=useState('');
 useEffect(()=>{let live=true;api().metrics(null).then(value=>{if(live)setResult(value);}).catch(err=>{if(live)setError(message(err));});return ()=>{live=false;};},[]);
 return <>{result?<><div className="cards">{result.rows.slice(0,4).map((row,i)=><MetricCard key={row.metric} label={['On leave today','Pending requests','Upcoming · 30 days','Returning · 7 days'][i]} icon={[CalendarDays,Inbox,CalendarClock,UserCheck][i]} value={Number(row.value)} onClick={()=>open(['Current absences','Register','Upcoming leave','Returning employees'][i],i===1?'Pending':'Approved')}/>)}</div><h3>Usage this month</h3><Grid rows={result.rows.slice(4)}/></>:<p>{error||'Loading leave activity…'}</p>}</>;
}
function EmployeeLookup(){
 const [rows,setRows]=useState<m.Row[]>([]),[searched,setSearched]=useState(false);
 return <details><summary>Find an employee record ID</summary><Fields fields={[str('search','Employee name or number')]} label="Find employee" save={async v=>{
  const matches=await window.hr.personnel.search({search:v.search});setRows(matches.rows.map(row=>({id:row.id,number:row.employeeNo,name:row.fullName})));setSearched(true);
 }}/>{searched&&<Grid rows={rows}/>}</details>;
}
function RequestForm({config,employee,today,after}:{config:m.Row[];employee?:number;today:string;after:(id:number)=>void}){
 const [input,setInput]=useState<m.RequestInput>(),[result,setResult]=useState<m.Result>();
 return <section><h2>New leave request</h2>{!employee&&<EmployeeLookup/>}<div onChange={()=>{setInput(undefined);setResult(undefined);}}><Fields fields={[
  {...number('employee','Employee record ID',employee),section:'Employee and leave type'},pick(config.filter(row=>row.record!=='Type'||row.active),'Type','type','Leave type'),{...when('requested','Original request date',today),section:'Dates and duration'},when('start','First absence date'),when('end','Last absence date'),
  choose('part','Day portion',['Full','AM','PM']),{...str('reason','Leave reason (optional)'),section:'Supporting information'},str('notes','Administrative notes (private)'),number('document','Supporting personnel document ID'),choose('intent','Action',['Preview counted dates','Save draft'])
 ]} label="Review request" save={async data=>{const value=makeRequest(data);
 if(data.intent==='Save draft'){const result=await api().create({input:value,status:'Draft'});after(result.id!);return;}
 setInput(undefined);const res=await api().previewRequest(value);setResult(res);setInput(value);}}/></div>
 {result&&<><p className="preview-note" role="status">{result.message}</p><Grid rows={result.rows}/></>}
 {input&&<Action label="Submit pending request" act={async()=>after((await api().create({input,status:'Pending'})).id!)}/>}</section>;
}
function RequestDetail({id,refresh}:{id:number;refresh:()=>void}){
 const [data,setData]=useState<m.Result>(),[error,setError]=useState('');
 async function load(){setData(await api().detail(id));}
 useEffect(()=>{void load().catch(err=>setError(message(err)));},[id]);
 if(!data)return <p>{error||'Loading request…'}</p>;
 const row=data.rows[0],status=row.status;
 const options=status==='Draft'?['Submit','Cancel']:status==='Pending'?['Approve','Reject','Cancel']:status==='Approved'?['Cancel']:[];
 return <section><h2>Request #{id} · {status}</h2><dl className="facts">{Object.entries(row).filter(([key])=>key!=='record').map(([key,value])=><div key={key}><dt>{key}</dt><dd>{key==='units'?m.days(Number(value))+' days':String(value??'—')}</dd></div>)}</dl>
 {['Day','History','Current preview'].map(name=><div key={name}><h3>{name}</h3><Grid rows={data.rows.filter(row=>row.record===name).map(row=>{if(!row.context)return row;const ctx=JSON.parse(String(row.context));return {...row,schedule:ctx.schedule,working:ctx.working?'Yes':'No',holiday:ctx.holiday};})}/></div>)}
 {data.message&&<p>{data.message}</p>}{options.length>0&&<Fields key={String(status)} fields={[choose('action','Decision',options),str('officer','Actual authorising officer or approval reference'),str('reason','Decision reason (required for rejection or cancellation)')]} label="Record decision" confirm="Record this decision and any corresponding balance transactions?" save={async value=>{
  await api().decision(m.decision.parse({...value,request:id,preview:data.token??''}));await load();refresh();
 }}/>}</section>;
}
export function EmployeeLeave({employee}:{employee:number}){
 const [view,setView]=useState('Summary'),[data,setData]=useState<m.Result>(),[config,setConfig]=useState<m.Row[]>([]),[error,setError]=useState(''),[id,setId]=useState(0);
 async function load(){const [summary,catalog]=await Promise.all([api().profile(employee),api().config(null)]);setData(summary);setConfig(catalog.rows);}
 useEffect(()=>{void load().catch(err=>setError(message(err)));},[employee]);
 return <>{nav(['Summary','New request'],view,setView)}{error&&<p role="alert">{error}</p>}{view==='New request'?<RequestForm config={config} employee={employee} today={localToday()} after={value=>{setId(value);setView('Detail');}}/>:
 view==='Detail'?<RequestDetail id={id} refresh={()=>void load()}/>:data?<>{['Policy','Balance','Request','Ledger','Accrual','Supporting document'].map(kind=><div key={kind}><h3>{kind}</h3><Grid rows={data.rows.filter(row=>row.record===kind)}/></div>)}</>:<p>Loading employee leave…</p>}</>;
}
function localToday(){const date=new Date();return [String(date.getFullYear()),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}
function Import({config}:{config:m.Row[]}){
 const [result,setResult]=useState<m.Result>();
 useEffect(()=>()=>{if(result?.token)void api().cancelImport(result.token).catch(()=>{});},[result?.token]);
 return <section><h2>Import balances or holidays</h2><p>Opening headers: employeeNo, leaveType, effective, days, source. Holiday headers: date, observed, name.</p>
 <Fields fields={[choose('kind','Import kind',['Opening','Holiday']),pick(config,'Calendar','calendar','Holiday calendar (holiday files only)')]} label="Select CSV or XLSX and preview" save={async value=>setResult(await api().previewImport({kind:value.kind as 'Opening'|'Holiday',calendar:num(value.calendar)}))}/>
 {result&&<><p>{result.message}</p><Grid rows={result.rows}/>{result.token&&<div className="actions"><Action label="Commit all validated rows" confirm="Commit the entire previewed import?" act={async()=>setResult(await api().commitImport(result.token!))}/><Action label="Cancel import" act={async()=>{await api().cancelImport(result.token!);setResult(undefined);}}/></div>}</>}</section>;
}
export function LeaveWorkspace({initialPage='Dashboard',initialFilter={},zone}:{initialPage?:string;initialFilter?:m.Filter;zone:string}){
 const scoped=(name:string)=>['Current absences','Returning employees','Upcoming leave'].includes(name);
 const today=businessDate(zone);
 const [scope,setScope]=useState(scoped(initialPage)?initialPage:''),[units,setUnits]=useState<{id:number;name:string;kind:string}[]>([]);
 useEffect(()=>{window.hr.personnel.masters(null).then(result=>setUnits(result.units)).catch(err=>setError(message(err)));},[]);
 const [page,setPage]=useState(scoped(initialPage)?'Calendar':initialPage),[config,setConfig]=useState<m.Row[]>([]),[q,setQ]=useState<m.Filter>(initialFilter),[report,setReport]=useState<zReport>('Balances');
 const [data,setData]=useState<m.Result>(),[error,setError]=useState(''),[id,setId]=useState(0),[revision,setRevision]=useState(0),[mode,setMode]=useState(scoped(initialPage)?'List':'Month'),[month,setMonth]=useState(localToday().slice(0,7)),[pending,setPending]=useState(false);
 const [effect,setEffect]=useState<m.Result>(),[through,setThrough]=useState(localToday());
 async function reload(){setConfig((await api().config(null)).rows);setRevision(value=>value+1);}
 useEffect(()=>{void reload().catch(err=>setError(message(err)));},[]);
 const first=month+'-01',last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
 useEffect(()=>{
  let live=true;setData(undefined);setError('');
  const work=page==='Register'?api().register(q):page==='Reports'?api().report({kind:report,filter:q}):page==='Calendar'?api().calendarView({...q,from:scope?(q.from||today):first,to:scope?(q.to||today):last,status:q.status||(pending?'':'Approved')}):null;
  work?.then(value=>{if(live)setData(scope?{...value,rows:value.rows.filter(row=>scope==='Returning employees'?row.record==='Return':row.record!=='Return')}:value);}).catch(err=>{if(live)setError(message(err));});return ()=>{live=false;};
 },[page,q,report,revision,first,last,pending,scope,today]);
 function changeMonth(delta:number){const date=new Date(first);date.setUTCMonth(date.getUTCMonth()+delta);setMonth(date.toISOString().slice(0,7));}
 function select(value:string){setScope('');setPage(value);setQ({});setEffect(undefined);setError('');}
 function detail(value:number){setId(value);setPage('Detail');}
 const filters:Field[]=[str('search','Search name or number'),number('employee','Employee ID'),...['department','position','site'].map(kind=>({key:kind,label:kind[0].toUpperCase()+kind.slice(1),options:[{label:'All',value:''},...units.filter(row=>row.kind===kind).map(row=>({label:row.name,value:String(row.id)}))]})),pick(config,'Type','type','Leave type'),choose('status','Status',['','Draft','Pending','Approved','Rejected','Cancelled']),
 ...(page==='Calendar'?[]:[when('from','From'),when('to','Through / balance date'),choose('sort','Sort',['Newest first','Oldest first'])])];
 return <>{nav(['Dashboard','Register','New request','Calendar','Reports','Balances','Accrual','Configuration','Import'],page,select)}{error&&<p role="alert">{error}</p>}
 {page==='Dashboard'?<section><h2>Leave dashboard</h2>{!config.some(row=>row.record==='Policy'&&row.confirmed===1)&&<p>No confirmed leave policies. Configure policies and employee assignments before calculating entitlement.</p>}<LeaveMetrics open={(view,status)=>{if(scoped(view)){select('Calendar');setMode('List');setScope(view);setQ({status,from:view==='Upcoming leave'?offsetDate(today,1):today,to:view==='Returning employees'?offsetDate(today,7):view==='Upcoming leave'?offsetDate(today,30):today});}else{select(view);setQ({status});}}}/></section>:
 page==='Configuration'?<Setup config={config} updated={reload}/>:page==='Import'?<Import config={config}/>:page==='New request'?<RequestForm config={config} today={localToday()} after={detail}/>:page==='Detail'?<RequestDetail id={id} refresh={()=>setRevision(value=>value+1)}/>:
 page==='Balances'?<section><h2>Employee balance</h2><Fields fields={[number('employee','Employee ID'),pick(config,'Type','type','Leave type'),when('date','Balance as of',localToday())]} label="Look up balance" save={async value=>setEffect(await api().balance({employee:Number(value.employee),type:Number(value.type),date:value.date}))}/>
 {effect&&<><p>{effect.message}</p><Grid rows={effect.rows}/><details><summary>Exact reconciliation values</summary><Grid exact rows={effect.rows}/></details></>}<details><summary>Post opening, allocation or adjustment</summary><Fields fields={[number('employee','Employee ID'),pick(config,'Type','type','Leave type'),when('effective','Effective date'),choose('kind','Transaction',['Opening','Manual allocation','Adjustment','Encashment']),str('days','Signed amount in days'),str('reason','Reason or source reference')]} label="Post transaction" confirm="Append this transaction to the employee ledger?" save={async v=>{const input=m.posting.parse({...Object.fromEntries(['kind','effective','reason'].map(key=>[key,v[key]])),employee:Number(v.employee),type:Number(v.type),units:m.decimalUnits(v.days)});await api().post(input);setEffect(await api().balance({employee:input.employee,type:input.type,date:input.effective}));}}/></details><EmployeeLookup/></section>:
 page==='Accrual'?<section><h2>Accrual processing</h2><label>Through date<input type="date" value={through} onChange={event=>{setThrough(event.target.value);setEffect(undefined);}}/></label>
 <Action label="Preview accruals" act={async()=>setEffect(await api().process({through,preview:true}))}/>{effect&&<><p>{effect.message}</p><Grid rows={effect.rows}/><Action label="Process eligible periods" confirm="Post eligible entitlement and cycle transactions?" act={async()=>setEffect(await api().process({through,preview:false}))}/></>}</section>:
 <section><h2>{page==='Register'?'Leave request register':page==='Reports'?'Leave reports':'Leave calendar'}</h2>
 {page==='Reports'&&<label>Report<select value={report} onChange={event=>{setReport(event.target.value as zReport);setQ({...q,page:0});}}>{m.reportKind.options.map(item=><option key={item}>{item}</option>)}</select></label>}
 {page==='Calendar'&&scope&&<p>{scope} · {q.from} – {q.to} <button className="text-button" onClick={()=>{setScope('');setQ({});}}>Show full month</button></p>}
 {page==='Calendar'&&!scope&&<div className="actions"><button aria-label="Previous month" onClick={()=>changeMonth(-1)}>‹</button><button onClick={()=>setMonth(localToday().slice(0,7))}>Today</button><button aria-label="Next month" onClick={()=>changeMonth(1)}>›</button><label>Month<input type="month" value={month} onChange={event=>{if(event.target.value)setMonth(event.target.value);}}/></label>{nav(['Month','List'],mode,setMode)}<label><input type="checkbox" checked={pending} onChange={event=>setPending(event.target.checked)}/> Include pending</label></div>}
 <details key={page}><summary>Search and filters</summary><Fields fields={filters} label="Apply filters" save={async v=>setQ(m.filter.parse({search:v.search,employee:num(v.employee),type:num(v.type),site:num(v.site),department:num(v.department),position:num(v.position),status:v.status,from:v.from||'',to:v.to||'',descending:v.sort!=='Oldest first'}))}/></details>
 {!data?<p>{error?'View unavailable.':'Loading records…'}</p>:<>
 {page==='Calendar'&&mode==='Month'?<div className="leave-month">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><strong key={day}>{day}</strong>)}{Array.from({length:(new Date(first).getUTCDay()+6)%7},(_,index)=><i key={'space'+index}/>)}{Array.from({length:Number(last.slice(8))},(_,index)=>{
  const day=month+'-'+String(index+1).padStart(2,'0');return <div key={day}><b>{index+1}</b>{data.rows.filter(row=>row.date===day).map(row=><button key={String(row.id)+row.record} data-state={row.record==='Return'?'Return':row.status} onClick={()=>detail(Number(row.id))}>{row.name} · {row.record==='Return'?'Returning':row.status}{row.staffingWarning?' · Staffing overlap':''}</button>)}</div>;})}</div>:<Grid exact={page==='Reports'&&report==='Transactions'} rows={data.rows} open={page==='Register'?detail:undefined}/>}
 {page!=='Calendar'&&<div className="actions"><button disabled={!q.page} onClick={()=>setQ({...q,page:(q.page??0)-1})}>Previous</button> Page {(q.page??0)+1} of {Math.max(1,Math.ceil((data.total??0)/50))} <button disabled={((q.page??0)+1)*50>=(data.total??0)} onClick={()=>setQ({...q,page:(q.page??0)+1})}>Next</button></div>}
 {page==='Reports'&&<Action label="Export filtered XLSX" confirm="Export a plaintext copy of this report?" act={async()=>setEffect(await api().export({kind:report,filter:q,confirmed:true}))}/>}
 {effect?.message&&<p role="status">{effect.message}</p>}</>}</section>}</>;
}
type zReport=typeof m.reportKind.options[number];
