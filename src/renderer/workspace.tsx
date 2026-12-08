import React,{useEffect,useState} from 'react';
import type {AuditRow,Settings} from '../shared/foundation';
import type {Employee} from '../shared/schema';
import {Form,current,passwords} from './forms';
import {Button} from './ui/button';

function Audit({settings}:{settings:Settings}){
  const [query,setQuery]=useState({search:'',from:'',to:'',outcome:'' as ''|'success'|'failure',page:0});
  const [rows,setRows]=useState<AuditRow[]>([]),[error,setError]=useState(false);
  useEffect(()=>{let live=true;window.hr.audit(query).then(value=>{if(live){setRows(value);setError(false);}}).catch(()=>{if(live)setError(true);});return ()=>{live=false;};},[query]);
  return <section><div className="filters">{(['search','from','to'] as const).map(key=><label key={key}>{{search:'Find action',from:'From (UTC)',to:'To (UTC)'}[key]}<input type={key==='search'?'search':'date'} value={query[key]} onChange={event=>setQuery({...query,[key]:event.target.value,page:0})}/></label>)}<label>Outcome<select value={query.outcome} onChange={event=>setQuery({...query,outcome:event.target.value as typeof query.outcome,page:0})}><option value="">All</option><option>success</option><option>failure</option></select></label></div>
    {error&&<p role="alert">Audit search failed.</p>}<table><thead><tr>{['Event','Time','Action','Actor','Entity','Outcome'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.id}</td><td>{new Date(row.stamp).toLocaleString(settings.dateFormat,{timeZone:settings.timeZone})}</td><td>{row.action}</td><td>{row.actor??'—'}</td><td>{row.entity} {row.target}</td><td>{row.outcome}</td></tr>)}</tbody></table>{!rows.length&&<p>No matching events.</p>}
    <div className="actions"><Button disabled={!query.page} onClick={()=>setQuery({...query,page:query.page-1})}>Previous</Button> Page {query.page+1} <Button disabled={rows.length<25} onClick={()=>setQuery({...query,page:query.page+1})}>Next</Button></div></section>;
}

export function Workspace({brand}:{brand:string}){
  const [page,setPage]=useState('Dashboard'),[rows,setRows]=useState<Employee[]>([]),[settings,setSettings]=useState<Settings>(),[toast,setToast]=useState(''),[due,setDue]=useState(false);
  useEffect(()=>{let live=true;Promise.all([window.hr.settings(),window.hr.listEmployees()]).then(([value,employees])=>{if(live){setSettings(value);setRows(employees);}}).catch(()=>{if(live)setToast('Workspace unavailable.');});
    const check=()=>window.hr.backupDue().then(value=>{if(live)setDue(value);}).catch(()=>{});
    void check();const timer=setInterval(check,60000);return ()=>{live=false;clearInterval(timer);};},[]);
  useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(''),6000);return ()=>clearTimeout(timer);}},[toast]);
  const pages=['Dashboard','Employees','Leave Management','Documents','Reports','Audit Logs','Backup & Restore','Settings'];
  return <div className="shell" data-theme={settings?.appearance}><aside><div className="wordmark">Baroju <small>HRMS</small></div><nav aria-label="Workspace">{pages.map(item=><button aria-current={page===item?'page':undefined} key={item} onClick={()=>setPage(item)}>{item}</button>)}</nav></aside><main>
    <header><img src={brand} alt="Baroju letterhead"/><details><summary>{settings?.administrator??'Account'}</summary><div className="menu"><button onClick={()=>setPage('Change password')}>Change password</button><button onClick={()=>void window.hr.lock()}>Lock workspace</button><button onClick={()=>void window.hr.logout()}>Sign out</button></div></details></header>
    <h1>{page}</h1>{toast&&<p className="toast" role="status">{toast}</p>}
    {!settings?<p>Loading workspace…</p>:page==='Dashboard'?<section><h2>{settings.company}</h2><p>Employee register</p><strong className="metric">{rows.length}</strong><p><Button onClick={()=>setPage('Employees')}>Manage employees</Button></p>{due&&<p>A scheduled backup is due. <button onClick={()=>setPage('Backup & Restore')}>Back up now</button></p>}</section>:
    page==='Employees'?<><section><h2>Add employee</h2><Form fields={[{key:'employeeNo',label:'Employee number'},{key:'fullName',label:'Full name'},{key:'position',label:'Position'},{key:'site',label:'Site',optional:true}]} submit="Save employee" onSave={async data=>{
      await window.hr.addEmployee({employeeNo:data.employeeNo,fullName:data.fullName,position:data.position,site:data.site});setRows(await window.hr.listEmployees());setToast('Employee saved.');}}/></section><section><h2>Employee register</h2><table><thead><tr>{['Number','Name','Position','Site'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.employeeNo}</td><td>{row.fullName}</td><td>{row.position}</td><td>{row.site}</td></tr>)}</tbody></table>{!rows.length&&<p>No employees registered.</p>}</section></>:
    page==='Settings'?<section><h2>Workspace preferences</h2><Form submit="Save preferences" fields={[
      {key:'company',label:'Company',value:settings.company},{key:'administrator',label:'Administrator display name',value:settings.administrator},
      {key:'dateFormat',label:'Date format locale',value:settings.dateFormat,options:['en-GB','en-US','en-CA']},{key:'currency',label:'Currency',value:settings.currency},
      {key:'timeZone',label:'Time zone',value:settings.timeZone},{key:'appearance',label:'Appearance',options:['light','dark'],value:settings.appearance},
      {key:'timeout',label:'Lock after inactive minutes',type:'number',min:1,max:120,value:settings.timeout},
      {key:'backupDays',label:'Backup interval in days (0 disables scheduling)',type:'number',min:0,max:90,value:settings.backupDays},
      {key:'retention',label:'Backups to keep per destination',type:'number',min:1,max:60,value:settings.retention}
    ]} onSave={async data=>{const value={...settings,...data,timeout:Number(data.timeout),backupDays:Number(data.backupDays),retention:Number(data.retention)};await window.hr.saveSettings(value);setSettings(await window.hr.settings());setToast('Preferences saved.');}}/></section>:
    page==='Audit Logs'?<Audit settings={settings}/>:page==='Change password'?<section><Form fields={[current,...passwords]} submit="Change password" onSave={async data=>window.hr.change({current:data.current,password:data.password,confirmation:data.confirmation})}/></section>:
    page==='Backup & Restore'?<><section><h2>Create encrypted backup</h2><p>Keep the passphrase separately. Select a company-controlled destination.</p><Form fields={[{key:'passphrase',label:'Backup passphrase (12 characters minimum)',type:'password',auto:'new-password'},{key:'scheduled',label:'Future backups',options:['Ask me each time','Schedule with this Windows account']}]} submit="Choose backup folder" onSave={async data=>{if(await window.hr.backup({passphrase:data.passphrase,scheduled:data.scheduled==='Schedule with this Windows account'})){setToast('Backup created.');setDue(false);}}}/></section>
      <section><h2>Restore workspace</h2><p>Restoring replaces employees, managed files, credentials and audit history. A safety backup uses the selected backup’s passphrase.</p>
      <Form fields={[current,{key:'passphrase',label:'Backup passphrase',type:'password'}]} confirm="Restore the selected backup and sign out of this workspace?" submit="Choose backup to restore" onSave={async data=>{await window.hr.restore({current:data.current,passphrase:data.passphrase});}}/></section></>:
    <section><h2>Coming soon</h2><p>{page} is unavailable in this version.</p></section>}</main></div>;
}
