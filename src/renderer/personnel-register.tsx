import {Avatar,Status} from './ui/desktop';
import React,{useEffect,useState} from 'react';
import * as model from '../shared/personnel';
import {Fields,Registration,message} from './personnel-form';
import {EmployeeProfile,Records} from './personnel-profile';
import {Button} from './ui/button';
const api=()=>window.hr.personnel;
function Exchange({query,refresh}:{query:model.Query;refresh:()=>void}){
  const [sheet,setSheet]=useState<{token:string;headers:string[]}|null>(null),[preview,setPreview]=useState<model.Preview>(),[error,setError]=useState('');
  const [columns,setColumns]=useState<string[]>(['employeeNo','fullName','department','position','site','status']);
  useEffect(()=>()=>{if(sheet)void api().cancel(sheet.token).catch(()=>{});},[sheet]);
  const run=(task:()=>Promise<void>)=>{setError('');void task().catch(err=>setError(message(err)));};
  return <section><h2>Import and export</h2><div className="actions"><Button onClick={()=>run(async()=>{await api().template(null);})}>Save Excel template</Button>
    <Button onClick={()=>run(async()=>{const result=await api().openSheet(null);if(result){setSheet(result);setPreview(undefined);}})}>Open XLSX or CSV</Button></div>
    {sheet&&<><h3>Map source columns</h3><div onChange={()=>setPreview(undefined)}><Fields fields={model.mappingFields.map(key=>({key,label:key,options:[{value:'',label:'Skip'},...sheet.headers.map((name,index)=>({value:String(index),label:name}))],
      initial:sheet.headers.includes(key)?String(sheet.headers.indexOf(key)):''}))} label="Validate and preview" save={async data=>{const mapping=Object.fromEntries(Object.entries(data).filter(([,value])=>value!=='').map(([key,value])=>[key,Number(value)]));
        setPreview(await api().preview({token:sheet.token,mapping}));}}/></div>
      {preview&&<><p>{preview.count} rows · {preview.errors.length} errors</p><Records rows={preview.sample.map(row=>({number:row[0],first:row[1],surname:row[2],commencement:row[3]}))} columns={['number','first','surname','commencement']}/>
      {preview.errors.map(item=><p key={item.row}>Row {item.row} — {item.message}</p>)}<Button disabled={!!preview.errors.length} onClick={()=>run(async()=>{
        if(window.confirm('Create all validated employees?')){const count=await api().commit(sheet.token);setSheet(null);setError(count+' employees imported.');refresh();}
      })}>Commit previewed rows</Button></>}<button onClick={()=>{setSheet(null);setPreview(undefined);}}>Cancel import</button></>}
    <h3>Export filtered register</h3><p>Exported files are unencrypted. Basic salary is exported in integer minor units.</p><div className="column-list">{model.columns.map(key=><label key={key}><input type="checkbox" checked={columns.includes(key)} onChange={()=>setColumns(columns.includes(key)?columns.filter(col=>col!==key):[...columns,key])}/>{key}</label>)}</div>
    <Button disabled={!columns.length} onClick={()=>run(async()=>{if(!window.confirm('Export the selected columns and current register filters?'))return;
      const sensitive=columns.some(key=>['identityType','identityNumber','basic','currency'].includes(key));if(sensitive&&!window.confirm('Include the selected sensitive identification or remuneration fields?'))return;
      const count=await api().exportSheet(model.sheetExport.parse({query,columns,sensitive,confirmed:true}));setError(count+' rows exported.');
    })}>Export selected columns</Button>{error&&<p role="status">{error}</p>}</section>;
}
export function Register({initial={},initialPage='Register',currency,zone}:{initial?:model.Query;initialPage?:string;currency:string;zone:string}){
  const [query,setQuery]=useState<model.Query>(initial),[page,setPage]=useState(initialPage),[rows,setRows]=useState<model.Row[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(true);
  const [masters,setMasters]=useState<Awaited<ReturnType<model.PersonnelAPI['masters']>>>(),[profile,setProfile]=useState<model.Profile>(),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const refresh=()=>setRevision(value=>value+1);
  useEffect(()=>{let live=true;setLoading(true);Promise.all([api().search(query),api().masters(null)]).then(([result,master])=>{
    if(live){setRows(result.rows);setTotal(result.total);setMasters(master);setError('');}
  }).catch(err=>{if(live)setError(message(err));}).finally(()=>{if(live)setLoading(false);});return ()=>{live=false;};},[revision,query]);
  async function show(id:number){const value=await api().profile(id);setProfile(value);setPage('Profile');}
  function filter(value:model.Query){setQuery({...query,...value,page:0});}
  const units=masters?.units??[],size=query.size??25,index=query.page??0;
  const count=Object.entries(query).filter(([key,value])=>!['page','size','sort','descending'].includes(key)&&Boolean(value)).length;
  return <><div className="register-nav actions">{['Register','New employee','Organisation','Import / Export'].map(item=><Button key={item} variant={item==='New employee'?'default':'secondary'} aria-current={page===item?'page':undefined} onClick={()=>{setPage(item);if(item==='Register')refresh();}}>{item==='New employee'?'Add employee':item}</Button>)}</div>
    {error&&<p role="alert">{error}</p>}
    {page==='Profile'&&profile?<EmployeeProfile zone={zone} key={profile.row.id} profile={profile} currency={currency} units={units} refresh={async()=>{await show(profile.row.id);refresh();}}/>:
    page==='New employee'?<section><h2>Register employee</h2><Registration units={units} currency={currency} done={id=>{void show(id).catch(err=>setError(message(err)));refresh();}}/></section>:
    page==='Import / Export'?<Exchange query={query} refresh={refresh}/>:page==='Organisation'&&masters?<section><h2>Organisational records</h2>
    <Fields fields={[{key:'kind',label:'Type',options:model.kinds},{key:'name',label:'Name',required:true}]} label="Create organisational record" save={async data=>{await api().saveMaster(model.master.parse(data));refresh();}}/>
    {units.map(unit=><details key={unit.id}><summary>{unit.kind} · {unit.name} {unit.active?'':'(Inactive)'}</summary><Fields fields={[{key:'name',label:'Name',initial:unit.name,required:true},{key:'state',label:'Availability',options:['Active','Inactive'],initial:unit.active?'Active':'Inactive'}]} label="Update record" save={async data=>{await api().saveMaster({id:unit.id,kind:unit.kind,name:data.name,active:data.state==='Active'});refresh();}}/></details>)}
    <h3>Employee numbering</h3><Fields fields={(['prefix','width','next'] as const).map(key=>({key,label:key,initial:masters.sequence[key],type:key==='prefix'?'text':'number'}))} label="Save sequence" save={async data=>{await api().numbering(model.sequence.parse({prefix:data.prefix,width:Number(data.width),next:Number(data.next)}));refresh();}}/></section>:
    <section className="register-panel"><div className="panel-heading"><h2>Employee register</h2><span>{total} {total===1?'record':'records'}</span></div><div className="filters primary-filters"><label>Search name or employee number<input type="search" value={query.search??''} onChange={event=>filter({search:event.target.value})}/></label>
    {model.kinds.map(kind=><label key={kind}>{kind[0].toUpperCase()+kind.slice(1)}<select value={query[kind]??''} onChange={event=>filter({[kind]:Number(event.target.value)||null})}><option value="">All</option>{units.filter(unit=>unit.kind===kind).map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>)}
    </div><div className="filter-actions"><details><summary>More filters ({count})</summary><div className="filters"><label>Employment group<select value={query.activity??''} onChange={event=>filter({activity:event.target.value as model.Query['activity']||undefined})}><option value="">All</option><option value="active">Active (including probation)</option><option value="inactive">Inactive or unconfirmed</option></select></label>
    <label>Status<select value={query.status??''} onChange={event=>filter({status:event.target.value as model.Query['status']||undefined})}><option value="">All</option>{model.statuses.map(item=><option key={item}>{item}</option>)}</select></label>
    <label>Expiry in 30 days<select value={query.due??''} onChange={event=>filter({due:event.target.value as model.Query['due']||undefined})}><option value="">All</option>{['contract','probation','document'].map(item=><option key={item}>{item}</option>)}</select></label>
    <label>Records<select value={query.archived?'Archived':'Current'} onChange={event=>filter({archived:event.target.value==='Archived'})}><option>Current</option><option>Archived</option></select></label>
    </div></details><button onClick={()=>setQuery({size:query.size})}>Clear all filters</button></div>
    <div className="register-table"><table><thead><tr>{[['Number','employeeNo'],['Name','fullName'],['Position',''],['Department',''],['Site',''],['Status',''],['Commencement','commencement'],['Contract expiry','expiry']].map(([name,key])=><th key={name} aria-sort={key&&query.sort===key?(query.descending?'descending':'ascending'):undefined}>{key?<button onClick={()=>filter({sort:key as model.Query['sort'],descending:query.sort===key?!query.descending:false})}>{name} ↕</button>:name}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}><td>{row.employeeNo}</td><td><div className="person-cell"><Avatar name={row.fullName}/><button className="text-button" onClick={()=>void show(row.id).catch(err=>setError(message(err)))}>{row.fullName}</button></div></td>{[row.position,row.department,row.site,row.status,row.commencement,[row.expiry,row.expiryFlag].filter(Boolean).join(' · ')].map((text,index)=><td key={index}>{index===3?<Status value={text}/>:text||'—'}</td>)}</tr>)}</tbody></table></div>
    {loading?<p>Loading register…</p>:!total&&<p>{count?'No employees match these filters.':'No employees registered. Add an employee to start the register.'}</p>}<div className="table-footer"><label>Rows per page<select value={size} onChange={event=>filter({size:Number(event.target.value) as model.Query['size']})}>{[10,25,50,100].map(item=><option key={item}>{item}</option>)}</select></label><Button disabled={!index} onClick={()=>setQuery({...query,page:index-1})}>Previous</Button>{total} records · Page {index+1}<Button disabled={(index+1)*size>=total} onClick={()=>setQuery({...query,page:index+1})}>Next</Button></div></section>}</>;
}
export function PersonnelMetrics({open}:{open:(query:model.Query)=>void}){
  const [data,setData]=useState<model.Metrics>(),[error,setError]=useState('');
  useEffect(()=>{api().dashboard(null).then(setData).catch(err=>setError(message(err)));},[]);
  if(!data)return <p>{error||'Loading register metrics…'}</p>;
  return <><div className="metric-grid">{[['Employees',data.total,{}],['Active (including probation)',data.active,{activity:'active'}],['Inactive or unconfirmed',data.inactive,{activity:'inactive'}],
    ['Contracts expiring',data.contract,{due:'contract'}],['Probation ending',data.probation,{due:'probation'}],['Employees with expiring documents',data.document,{due:'document'}]].map(([label,count,filter])=><div key={String(label)}><strong className="metric">{String(count)}</strong>{filter?<button onClick={()=>open(filter as model.Query)}>{String(label)}</button>:<span>{String(label)}</span>}</div>)}</div><p>Expirations cover the next 30 days.</p>
    {model.kinds.filter(kind=>kind!=='position').map(kind=><div key={kind}><h3>Employees by {kind}</h3>{data.groups.filter(group=>group.kind===kind).map(group=><Button variant="secondary" key={group.id} onClick={()=>open({[kind]:group.id})}>{group.name} · {group.count}</Button>)}{!data.groups.some(group=>group.kind===kind)&&<p>No assigned employees.</p>}</div>)}</>;
}
