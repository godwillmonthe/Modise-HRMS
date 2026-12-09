import React from 'react';
import { ChevronRight, CheckCircle2, Clock3, CircleMinus, CircleDot } from 'lucide-react';
import {DAY,days} from '../../shared/leave';
import markBase from '../../../resources/branding/image2.png?url';
import markForeground from '../../../resources/branding/image3.png?url';

export function Brand(){return <div className="brand"><span className="brand-mark" aria-hidden="true"><img src={markBase} alt=""/><img src={markForeground} alt=""/></span><span>Baroju <small>HRMS</small></span></div>;}
export function Avatar({name}:{name:string}){return <span aria-hidden="true" className="avatar">{name.trim().split(/\s+/).filter((_,i,a)=>i===0||i===a.length-1).map(v=>v[0]).join('').toUpperCase()}</span>;}
export function Status({value}:{value:string}){
 const tone=['Approved','Active','success'].includes(value)?'good':['Probation','Pending','Draft'].includes(value)?'waiting':['Rejected','Terminated','failure'].includes(value)?'negative':'quiet';
 const Icon=tone==='good'?CheckCircle2:tone==='waiting'?Clock3:tone==='negative'?CircleMinus:CircleDot;
 return <span className={'status '+tone}><Icon size={13} aria-hidden="true"/>{value}</span>;
}
export function BalanceAmount({units}:{units:number}){return <span className="balance-amount" title={days(units)+' days exactly'}>{(units/DAY).toFixed(2)}</span>;}
export function MetricCard({label,value,icon:Icon,onClick}:{label:string;value:number;icon:typeof ChevronRight;onClick:()=>void}){
 return <button className="metric-card" onClick={onClick}><span className="metric-label"><Icon size={18}/>{label}</span><strong className="metric">{value}</strong><ChevronRight className="metric-link" size={16}/></button>;
}
export const friendly=(key:string)=>({employeeNo:'Employee number',asOf:'As of',futureCommitments:'Approved commitments',projected:'Projected balance',units:'Duration',kind:'Transaction',due:'Due date',annual:'Annual entitlement',type:'Type',id:'ID'}[key]??key.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
export function businessDate(zone:string){return new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone}).format(new Date());}
export function offsetDate(date:string,days:number){return new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);}
