import {Avatar,Status,friendly,businessDate} from './ui/desktop';
import {CorrectRecord,EmploymentRecords,type Target} from './employment-correction';
import {DocumentCentre} from './document-centre';
import {EmployeeLeave} from './leave';
import React,{useState} from 'react';
import * as model from '../shared/personnel';
import {Fields,agreement,assignment,contactFields,contractFields,emergency,has,message,orgFields,payFields,personalFields,person,remuneration} from './personnel-form';
import {Button} from './ui/button';

export function Records({rows,columns}:{rows:model.DataRow[];columns:string[]}){
  if(!rows.length)return <p>No records available.</p>;
  return <table><thead><tr>{columns.map(key=><th key={key}>{friendly(key)}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{columns.map(key=><td key={key}>{row[key]??'—'}</td>)}</tr>)}</tbody></table>;
}
export function EmployeeProfile({profile,units,refresh,currency,zone}:{zone:string;profile:model.Profile;units:model.Unit[];refresh:()=>Promise<void>;currency:string}){
  const {row}=profile,employee=row.id,api=window.hr.personnel;
  const [tab,setTab]=useState('Overview'),[edit,setEdit]=useState(false),[amount,setAmount]=useState<model.Amount|null|undefined>(),[feedback,setFeedback]=useState('');
  async function saved(task:Promise<unknown>){await task;await refresh();setEdit(false);setFeedback('Record saved.');}
  const [target,setTarget]=useState<Target>();
  const editButton=!row.archived&&<Button onClick={()=>setEdit(!edit)}>{edit?'Cancel edit':tab==='Personal information'?'Edit employee information':'Edit emergency contact'}</Button>;
  return <>{target&&<CorrectRecord target={target} profile={profile} units={units} close={()=>setTarget(undefined)} saved={refresh}/>}<div className="identity"><Avatar name={row.fullName}/><div><small>{row.employeeNo}</small><h2>{row.fullName}</h2><p>{[row.position,row.department,row.site].filter(Boolean).join(' · ')||'Assignment pending'}</p></div><Status value={row.status}/>{row.archived&&<Status value="Archived"/>}</div>
    <div className="personnel-tabs">{['Overview','Personal information','Employment','Compensation','Emergency contacts','Documents','Employment history','Leave'].map(item=><button key={item} aria-current={tab===item?'page':undefined} onClick={()=>{setTab(item);setEdit(false);setFeedback('');setAmount(undefined);}}>{item}</button>)}</div>
    <section key={tab}><h2>{tab}</h2>{feedback&&<p role="status">{feedback}</p>}
    {tab==='Overview'?<><dl className="facts">{Object.entries({'Employee number':row.employeeNo,'Employment commencement':row.commencement,'Contract expiry':row.expiry,'Probation end':row.probation,'Reporting manager':profile.assignments.find(a=>String(a.effective)<=businessDate(zone))?.manager??(row.managerName||'Unassigned')}).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value||'Unrecorded'}</dd></div>)}</dl>
      {!row.archived&&<button onClick={()=>setTarget({kind:"employee"})}>Correct employee number or commencement</button>}
      <details className="danger-zone"><summary>{row.archived?'Restore archived record':'Archive employee record'}</summary><Fields fields={[{key:'reason',label:'Reason',required:true}]} label={row.archived?'Restore record':'Archive record'} confirm="Change the archive state of this employee?" save={async data=>saved(api.archive({employee,archived:!row.archived,reason:data.reason}))}/></details></>:
    tab==='Personal information'?<>{editButton}{edit?<Fields fields={personalFields.map(field=>({...field,initial:profile.personal?.[field.key as keyof typeof profile.personal]}))} label="Save personal information" save={async data=>saved(api.personal({employee,value:person(data)}))}/>:
      <dl className="facts">{personalFields.map(field=><div key={field.key}><dt>{field.label}</dt><dd>{profile.personal?.[field.key as keyof typeof profile.personal]||'Unrecorded'}</dd></div>)}</dl>}</>:
    tab==='Emergency contacts'?<>{editButton}{edit?<Fields fields={contactFields.map(field=>({...field,initial:profile.contact?.[(field.key==='contactPhone'?'phone':field.key) as keyof typeof profile.contact]}))} label="Save contact" save={async data=>saved(api.contact({employee,value:emergency(data)}))}/>:<Records rows={profile.contact?[profile.contact]:[]} columns={['name','relationship','phone','alternative']}/>}</>:
    tab==='Employment'?<>{!row.archived&&profile.assignments[0]&&<Button onClick={()=>setTarget({kind:'assignment',record:profile.assignments[0]})}>Correct Record</Button>}{!row.archived&&<details><summary>Record Employment Change</summary><p>Use this for a genuine employment event. Future-dated changes are unsupported. Select a date from {String(profile.assignments[0]?.effective||row.commencement)} through {businessDate(zone)}.</p><Fields fields={[
      {key:'action',label:'Lifecycle event',required:true,options:[{value:'',label:'Choose an employment change'},...model.actions]},{key:'effective',label:'Effective date',type:'date',initial:businessDate(zone),required:true},{key:'reason',label:'Reason',required:true},
      ...orgFields(units,row),...contractFields]} label="Record change" confirm="Apply this dated change to the employment history?" save={async data=>saved(api.lifecycle(model.lifecycle.parse({employee,action:data.action,effective:data.effective,reason:data.reason,
        assignment:assignment(data),contract:has(data,contractFields)?agreement(data):undefined})))}/></details>}<EmploymentRecords profile={profile} open={setTarget}/></>:
    tab==='Employment history'?<><EmploymentRecords profile={profile} open={setTarget}/><h3>Administrative corrections</h3><Records rows={profile.corrections} columns={['created','kind','changes','reason','reconciliation']}/><h3>Lifecycle events</h3><Records rows={profile.events} columns={['effective','action','reason']}/></>:
    tab==='Compensation'?<><Records rows={profile.rates.map(rate=>({...rate,basic:(Number(rate.basic)/100).toFixed(2)}))} columns={['start','end','basic','currency','reason']}/>
      <Fields fields={[{key:'date',label:'Remuneration as of',type:'date',required:true}]} label="Look up remuneration" save={async data=>setAmount(await api.asOf({employee,date:data.date}))}/>
      {amount===null?<p>No remuneration on that date.</p>:amount&&<p>{amount.currency} {(amount.basic/100).toFixed(2)} basic{amount.allowances.map(item=>' + '+item.name+' '+(item.amount/100).toFixed(2)).join('')} · Total {(amount.total/100).toFixed(2)}</p>}
      {!row.archived&&<details><summary>Add remuneration period</summary><Fields fields={payFields.map(field=>({...field,required:['basic','currency','payReason','start'].includes(field.key),initial:field.key==='currency'?currency:field.initial}))} label="Save compensation" save={async data=>saved(api.compensation({employee,value:remuneration(data)}))}/></details>}</>:
    tab==='Documents'?<><DocumentCentre employee={employee}/><h3>Uploaded personnel documents</h3>{profile.documents.map(doc=><details key={doc.id}><summary>{doc.title} · v{doc.version} {doc.archived?'(Archived)':''}</summary><Records rows={[doc]} columns={['category','issued','expiry','created','size','hash']}/>
      {!doc.archived&&<><Fields fields={doc.category==='Medical fitness'?[{key:'current',label:'Re-enter administrator password',type:'password',required:true}]:[]} label="Export document" confirm="Export an unencrypted copy outside the workspace?" save={async data=>{if(await api.exportDocument({id:Number(doc.id),current:data.current??''}))setFeedback('Document exported.');}}/>
      <button onClick={async()=>{if(window.confirm('Archive this document version?'))try{await saved(api.archiveDocument(Number(doc.id)));}catch(error){setFeedback(message(error));}}}>Archive version</button></>}</details>)}{!profile.documents.length&&<p>No documents attached.</p>}
      {!row.archived&&<Fields fields={[{key:'title',label:'Document title',required:true},{key:'category',label:'Category',options:model.categories},{key:'issued',label:'Issue date',type:'date'},{key:'expiry',label:'Expiry date',type:'date'}]} label="Choose attachment" save={async data=>{if(await api.attach(model.documentMeta.parse({...data,employee})))await saved(Promise.resolve());}}/>}</>:
    <EmployeeLeave employee={employee}/>}</section></>;
}
