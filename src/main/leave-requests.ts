import {createHash} from 'node:crypto';
import * as m from '../shared/leave';
import type {z} from 'zod';
import {boundedDates,distance,stamp} from './leave-dates';
import {LeaveStore,stop} from './leave-store';

type Stored=m.RequestInput&{id:number;status:string;units:number;officer:string};
type Day={date:string;units:number;part:string;version:number;context:string;department:number|null;site:number|null;position:number|null};
export class LeaveRequests{
 constructor(readonly db:LeaveStore){}
 record(id:number){return this.db.one<Stored>('SELECT r.*,l.document FROM leave_requests r LEFT JOIN leave_documents l ON l.request=r.id WHERE r.id=?',id)??stop('Unknown leave request.');}
 calculate(input:m.RequestInput,ignore=0){
  const db=this.db,days:Day[]=[],limits:m.TypeRules[]=[];
  if(!db.scalar('SELECT active FROM leave_types WHERE id=?',input.type))stop('Leave type is inactive or unconfigured.');
  if(input.document&&!db.scalar('SELECT count(*) FROM employee_files WHERE employee=? AND id=? AND archived=0',input.employee,input.document))stop('Select an active document belonging to this employee.');
  for(const date of boundedDates(input.start,input.end)){
    const version=db.assigned(input.employee,input.type,date),rules=m.rules.parse(JSON.parse(version.rules)),flags=m.typeRules.parse(JSON.parse(version.type_rules));
    const job=db.job(input.employee,date);
    if(!job||!db.eligible(job,input.employee,date,rules))stop('Employee is ineligible on '+date);
    if(input.part!=='Full'&&!flags.half)stop('Policy excludes half days.');
    if(flags.document&&!input.document)stop('A supporting document is required.');
    const roster=db.one<{id:number;schedule:number;anchor:string;pattern:string;name:string}>(`SELECT r.id,s.id schedule,s.anchor,s.pattern,s.name FROM rosters r JOIN work_schedules s ON s.id=r.schedule WHERE (r.employee=? OR (r.employee IS NULL AND r.site=?)) AND r.start<=? AND (r.end='' OR r.end>=?) ORDER BY r.employee IS NULL LIMIT 1`,input.employee,job.site,date,date);
    const override=db.one<{working:number;reason:string}>('SELECT working,reason FROM roster_exceptions WHERE employee=? AND date=?',input.employee,date);
    if(!roster&&!override)stop('Configure a roster or an audited date override for '+date);
    const offset=roster?distance(roster.anchor,date):0;
    const work=override?Boolean(override.working):roster!.pattern[(offset%roster!.pattern.length+roster!.pattern.length)%roster!.pattern.length]==='1';
    let holiday='',calendar:number|null=null;
    if(rules.holidays==='Exclude verified holidays'){
      ({calendar,holiday}=db.holidayAt(job.site,date));
    }
    const units=work&&!holiday?(input.part==='Full'?m.DAY:m.DAY/2):0;
    if(units&&db.scalar(`SELECT count(*) FROM leave_days d JOIN leave_requests r ON r.id=d.request WHERE r.employee=? AND r.id<>? AND r.status IN ('Pending','Approved') AND d.date=? AND d.units>0 AND (d.part='Full' OR ?='Full' OR d.part=?)`,input.employee,ignore,date,input.part,input.part))stop('Overlapping absence on '+date);
    const context=JSON.stringify({schedule:roster?.name??'Manual resolution',roster:roster?.id??null,pattern:roster?.pattern??'',anchor:roster?.anchor??'',override:override??null,calendar,holiday,working:work,paid:flags.paid,tracked:flags.tracked,negative:flags.negative});
    days.push({date,units,part:input.part,version:version.id,context,department:job.department,position:job.position,site:job.site});limits.push(flags);
  }
  const units=days.reduce((sum,day)=>sum+day.units,0);
  if(!units||limits.some(flags=>units<flags.minimum||units>flags.maximum))stop('Counted duration falls outside the applicable limits.');
  const tracked=days.filter(day=>JSON.parse(day.context).tracked&&day.units);
  const timeline=db.all<{effective:string;units:number}>('SELECT effective,sum(units) units FROM leave_ledger WHERE employee=? AND type=? GROUP BY effective ORDER BY effective',input.employee,input.type);
  const totals=new Map(timeline.map(row=>[row.effective,row.units]));
  for(const day of tracked)totals.set(day.date,(totals.get(day.date)??0)-day.units);
  let running=0,sufficient=true;for(const date of [...totals.keys()].sort()){
    running+=totals.get(date)!;
    if(tracked.length&&date>=tracked[0].date&&running<0&&!limits.every(flags=>flags.negative))sufficient=false;
  }
  const balance=db.balance(input.employee,input.type,db.today()),projected=balance.projected-tracked.reduce((sum,day)=>sum+day.units,0);
  const token=createHash('sha256').update(JSON.stringify([input.employee,input.type,input.document,days,balance,sufficient])).digest('hex');
  return {days,units,projected,sufficient,token,officer:limits.some(flags=>flags.approval)};
 }
 preview(input:m.RequestInput,id=0):m.Result{
  const result=this.calculate(input,id);
  return {rows:result.days.map(day=>{const ctx=JSON.parse(day.context);return {date:day.date,part:day.part,days:m.days(day.units),schedule:String(ctx.schedule),holiday:String(ctx.holiday),policy:day.version};}),token:result.token,
   message:'Counted '+m.days(result.units)+' days. Projected balance '+m.days(result.projected)+' days.'+(result.sufficient?'':' Insufficient entitlement.')};
 }
 private snapshot(id:number,days:Day[]){
  this.db.run('DELETE FROM leave_days WHERE request=?',id);
  for(const day of days)this.db.run('INSERT INTO leave_days VALUES(@request,@date,@part,@units,@version,@context,@department,@position,@site)',{request:id,...day});
 }
 private history(id:number,status:string,reason:string){
  this.db.run('INSERT INTO leave_history(request,status,reason,actor,created) VALUES(?,?,?,1,?)',id,status,reason,stamp());
  this.db.audit('request.'+status.toLowerCase(),id);
 }
 create(input:m.RequestInput,status:'Draft'|'Pending'){
  const db=this.db;
  if(input.requested>db.today())stop('Request date cannot be in the future.');
  if(input.document&&!db.scalar('SELECT count(*) FROM employee_files WHERE id=? AND employee=? AND archived=0',input.document,input.employee))stop('Invalid supporting document.');
  const calculation=status==='Pending'?this.calculate(input):null;
  const id=Number(db.run('INSERT INTO leave_requests(employee,type,start,end,part,reason,notes,requested,status,units,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',input.employee,input.type,input.start,input.end,input.part,input.reason,input.notes,input.requested,status,calculation?.units??0,stamp()).lastInsertRowid);
  if(input.document)db.run('INSERT INTO leave_documents VALUES(?,?)',id,input.document);
  if(calculation)this.snapshot(id,calculation.days);
  this.history(id,status,'');return {id,rows:[]};
 }
 detail(id:number):m.Result{
  const request=this.record(id);
  const rows:m.Row[]=[{...request,record:'Request'},...this.db.all("SELECT date,part,units,version,context,'Day' record FROM leave_days WHERE request=? ORDER BY date",id),
   ...this.db.all("SELECT status,reason,actor,created,'History' record FROM leave_history WHERE request=? ORDER BY id",id)];
  if(request.status==='Pending'||request.status==='Draft'){
    try{const preview=this.preview(request,id);return {rows:[...rows,...preview.rows.map(row=>({...row,record:'Current preview'}))],token:preview.token,message:preview.message};}
    catch(error){return {rows,message:error instanceof Error?error.message:'Preview unavailable'};}
  }
  return {rows};
 }
 decide(input:z.output<typeof m.decision>){
  const db=this.db,record=this.record(input.request);
  const transitions:Record<string,string[]>={Submit:['Draft'],Approve:['Pending'],Reject:['Pending'],Cancel:['Draft','Pending','Approved']};
  if(!transitions[input.action].includes(record.status))stop('Invalid or duplicate status transition.');
  if(['Reject','Cancel'].includes(input.action)&&!input.reason)stop('Record a decision reason.');
  const status={Submit:'Pending',Approve:'Approved',Reject:'Rejected',Cancel:'Cancelled'}[input.action];
  if(input.action==='Submit'||input.action==='Approve'){
    const calc=this.calculate(record,record.id);
    if(input.action==='Approve'){
      if(input.preview!==calc.token)stop('Review the updated day breakdown and balance.');
      if(!calc.sufficient)stop('Insufficient entitlement including approved commitments.');
      if(calc.officer&&!input.officer)stop('Enter the actual authorising officer or reference.');
      for(const day of calc.days)if(day.units&&JSON.parse(day.context).tracked)db.ledger(record.employee,record.type,day.date,'Deduction',-day.units,'request:'+record.id+':'+day.date,'Approved leave',day.version,record.id);
    }
    this.snapshot(record.id,calc.days);db.run('UPDATE leave_requests SET units=?,officer=? WHERE id=?',calc.units,input.officer,record.id);
  }
  if(input.action==='Cancel'&&record.status==='Approved'){
    for(const item of db.all<{id:number;effective:string;units:number;version:number}>("SELECT id,effective,units,version FROM leave_ledger WHERE request=? AND kind='Deduction'",record.id))
      db.ledger(record.employee,record.type,item.effective,'Reversal',-item.units,'reversal:'+item.id,'Cancelled leave',item.version,record.id);
  }
  db.run('UPDATE leave_requests SET status=? WHERE id=?',status,record.id);this.history(record.id,status,input.reason);return {rows:[],id:record.id};
 }
}
