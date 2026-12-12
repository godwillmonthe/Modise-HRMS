import {LayoutDashboard,Users,CalendarDays,Files,ChartColumn,ScrollText,DatabaseBackup,Settings as SettingsIcon,PanelLeftClose,PanelLeftOpen,ChevronDown,ChevronRight,HardDrive,LockKeyhole,LogOut,KeyRound} from 'lucide-react';
import {Dashboard} from './dashboard';
import {Brand,Avatar} from './ui/desktop';
import type {Filter} from '../shared/leave';
import manifest from '../../package.json';
import {DocumentCentre} from './document-centre';
import {LeaveWorkspace} from './leave';
import React,{useEffect,useState} from 'react';
import type {AuditRow,Settings} from '../shared/foundation';
import type {Query} from '../shared/personnel';
import {Register} from './personnel-register';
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

export function Workspace({onAppearance}:{onAppearance:(appearance:'light'|'dark')=>void}){
  const [page,setPage]=useState('Dashboard'),[initial,setInitial]=useState<Query>({}),[settings,setSettings]=useState<Settings>(),[toast,setToast]=useState(''),[due,setDue]=useState(false);
  useEffect(()=>{let live=true;window.hr.settings().then(value=>{if(live)setSettings(value);}).catch(()=>{if(live)setToast('Workspace unavailable.');});
    const check=()=>window.hr.backupDue().then(value=>{if(live)setDue(value);}).catch(()=>{});
    void check();const timer=setInterval(check,60000);return ()=>{live=false;clearInterval(timer);};},[]);
  useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(''),6000);return ()=>clearTimeout(timer);}},[toast]);
  const [collapsed,setCollapsed]=useState(false),[sub,setSub]=useState('Register'),[leaveFilter,setLeaveFilter]=useState<Filter>({});
  function navigate(item:string){setToast('');setInitial({});setLeaveFilter({});setSub(item==='Leave Management'?'Dashboard':'Register');setPage(item);}
  const icons=[LayoutDashboard,Users,CalendarDays,Files,ChartColumn,ScrollText,DatabaseBackup,SettingsIcon];
  useEffect(()=>{if(settings)onAppearance(settings.appearance);},[settings,onAppearance]);
  useEffect(()=>{const close=(event:PointerEvent)=>{const menu=document.querySelector<HTMLDetailsElement>('.account-area details[open]');if(menu&&event.target instanceof Node&&!menu.contains(event.target))menu.open=false;};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
  const pages=['Dashboard','Employees','Leave Management','Documents','Reports','Audit Logs','Backup & Restore','Settings'];
  return <div className="shell" data-collapsed={collapsed} data-theme={settings?.appearance}><aside><Brand/><nav aria-label="Application navigation">{['Workspace','Administration'].map((group,i)=><div key={group}><span className="nav-group">{group}</span>{pages.slice(i?5:0,i?8:5).map(item=>{const Icon=icons[pages.indexOf(item)];return <button aria-current={page===item?'page':undefined} aria-label={item} title={item} key={item} onClick={()=>navigate(item)}><Icon size={18}/><span>{item}</span></button>;})}</div>)}</nav><div className="rail-footer"><HardDrive size={17}/><span>Local workspace<small>Version {manifest.version}</small></span></div></aside><main>
    <header className="app-header"><div className="crumb"><button aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen/>:<PanelLeftClose/>}</button><span>{pages.indexOf(page)>=5?'Administration':'Workspace'}</span><ChevronRight size={14}/><b>{page}</b></div><div className="account-area">{due&&<button className="backup-reminder" onClick={()=>navigate('Backup & Restore')}>Backup due</button>}<details onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary><Avatar name={settings?.administrator??'Administrator'}/>{settings?.administrator??'Account'}<ChevronDown size={14}/></summary><div className="menu"><button onClick={()=>navigate('Change password')}><KeyRound/>Change password</button><button onClick={()=>void window.hr.lock()}><LockKeyhole/>Lock workspace</button><button onClick={()=>void window.hr.logout()}><LogOut/>Sign out</button></div></details></div></header>
    <div className="work-content" key={page}><h1>{page}</h1>{toast&&<p className="toast" role="status">{toast}</p>}
    {!settings?<p>Loading workspace…</p>:page==='Dashboard'?<Dashboard zone={settings.timeZone} due={due} openEmployees={(q,sub='Register')=>{setInitial(q);setSub(sub);setPage('Employees');}} openLeave={(sub,q={})=>{setLeaveFilter(q);setSub(sub);setPage('Leave Management');}} backup={()=>navigate('Backup & Restore')}/>:
    page==='Leave Management'?<LeaveWorkspace zone={settings.timeZone} initialPage={sub} initialFilter={leaveFilter}/>:page==='Employees'?<Register zone={settings.timeZone} initial={initial} initialPage={sub} currency={settings.currency}/>:
    page==='Documents'?<DocumentCentre/>:page==='Settings'?<section><h2>Workspace preferences</h2><Form submit="Save preferences" fields={[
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
    <section><h2>Coming soon</h2><p>{page} is unavailable in this version.</p></section>}</div></main></div>;
}
