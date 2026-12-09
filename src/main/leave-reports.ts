import * as m from '../shared/leave';
import type {z} from 'zod';
import {LeaveStore,stop} from './leave-store';
import {shift,distance} from './leave-dates';
type Filter=z.output<typeof m.filter>;
const requestSource=`FROM leave_requests r JOIN employees e ON e.id=r.employee JOIN leave_types t ON t.id=r.type`;
const rosterAt=(date:string)=>` LEFT JOIN assignments j ON j.id=(SELECT a.id FROM assignments a WHERE a.employee=e.id AND a.effective<=${date} ORDER BY a.effective DESC,a.id DESC LIMIT 1)`;
export class LeaveReports{
 constructor(readonly db:LeaveStore){}
 private filters(q:Filter,date:string,end:string,org:string,request:boolean){
  const clauses=['1=1'];const params:Record<string,string|number>={};
  for(const [name,column] of [['employee','e.id'],['type','t.id'],['site',org+'.site'],['department',org+'.department'],['position',org+'.position']] as const){
   if(q[name]){params[name]=q[name]!;clauses.push(column+'=@'+name);}
  }
  if(q.search){params.search=q.search;clauses.push('(instr(lower(e.full_name),lower(@search)) OR instr(lower(e.employee_no),lower(@search)))');}
  if(request&&q.status){params.status=q.status;clauses.push('r.status=@status');}
  if(q.from){params.from=q.from;clauses.push(end+'>=@from');}
  if(q.to){params.to=q.to;clauses.push(date+'<=@to');}
  return {where:' WHERE '+clauses.join(' AND '),params};
 }
 returnDate(employee:number,end:string,type:number){
  const version=this.db.one<{rules:string}>("SELECT v.rules FROM leave_assignments a JOIN leave_versions v ON v.id=a.version WHERE a.employee=? AND a.type=? AND a.start<=? AND (a.end='' OR a.end>=?)",employee,type,end,end);
  const exclude=version&&JSON.parse(version.rules).holidays==='Exclude verified holidays';
  for(let index=1;index<=120;index++){
   const date=shift(end,index),job=this.db.job(employee,date);
   if(!job||!['Active','Probation'].includes(job.status))return '';
   const exception=this.db.one<{working:number}>('SELECT working FROM roster_exceptions WHERE employee=? AND date=?',employee,date);
   const schedule=this.db.one<{pattern:string;anchor:string}>(`SELECT s.pattern,s.anchor FROM rosters r JOIN work_schedules s ON s.id=r.schedule WHERE (r.employee=? OR (r.employee IS NULL AND r.site=?)) AND r.start<=? AND (r.end='' OR r.end>=?) ORDER BY r.employee IS NULL LIMIT 1`,employee,job.site,date,date);
   if(!exception&&!schedule)return '';
   const pattern=schedule?.pattern??'0',offset=schedule?distance(schedule.anchor,date):0;
   if(!(exception?exception.working:pattern[(offset%pattern.length+pattern.length)%pattern.length]==='1'))continue;
   if(exclude){try{if(this.db.holidayAt(job.site,date).holiday)continue;}catch{return '';}}
   if(this.db.scalar("SELECT sum(d.units) FROM leave_days d JOIN leave_requests r ON r.id=d.request WHERE r.employee=? AND r.status='Approved' AND d.date=?",employee,date)<m.DAY)return date;
  }return '';
 }
 report(kind:z.output<typeof m.reportKind>,query:Filter,limit=50,offset=query.page*limit):m.Result{
  const db=this.db,sort=query.descending?' DESC':' ASC';let sql:string,order:string;
  const usage=['Usage','Departments','Sites'].includes(kind),requests=kind==='Requests';
  const point=usage?'d.date':requests?'r.start':kind==='Transactions'?'l.effective':'@asOf';
  const q=kind==='Balances'?{...query,from:'',to:''}:query;
  const {params,where}=this.filters(q,point,requests?'r.end':point,usage?'d':'j',usage||requests);
  if(requests){
   params.today=db.today();
   sql=`SELECT r.id,r.type,e.id employee,e.employee_no number,e.full_name name,t.name leaveType,r.start,r.end,r.status,r.part,r.units,j.department,j.site,
   CASE WHEN r.status<>'Approved' THEN r.status WHEN r.start>@today THEN 'Upcoming' WHEN r.end<@today THEN 'Completed' ELSE 'Ongoing' END phase ${requestSource} ${rosterAt('r.start')} ${where}`;order='r.start'+sort+',r.id'+sort;
  }else if(kind==='Transactions'){
   sql=`SELECT l.id,e.id employee,e.employee_no number,e.full_name name,t.name leaveType,l.effective,l.kind,l.units,l.source,l.actor,l.created FROM leave_ledger l JOIN employees e ON e.id=l.employee JOIN leave_types t ON t.id=l.type ${rosterAt('l.effective')} ${where}`;order='l.effective'+sort+',l.id'+sort;
  }else if(kind==='Balances'){
   params.asOf=query.to||db.today();
   sql=`SELECT e.id employee,e.employee_no number,e.full_name name,t.id type,t.name leaveType,@asOf asOf FROM leave_accounts a JOIN employees e ON e.id=a.employee JOIN leave_types t ON t.id=a.type ${rosterAt('@asOf')} ${where}`;order='e.full_name'+sort+',t.id';
  }else{
   const source=requestSource+' JOIN leave_days d ON d.request=r.id LEFT JOIN org_units dep ON dep.id=d.department LEFT JOIN org_units site ON site.id=d.site '+where+" AND r.status='Approved' AND d.units>0";
   if(kind==='Usage'){sql='SELECT d.date,e.id employee,e.employee_no number,e.full_name name,t.name leaveType,d.units,dep.name department,site.name site '+source;order='d.date'+sort+',e.id';}
   else{const group=kind==='Departments'?'dep':'site';sql="SELECT coalesce("+group+".name,'Unassigned') unit,count(DISTINCT e.id) employees,sum(d.units) units "+source+' GROUP BY '+group+'.id';order='unit'+sort;}
  }
  const total=db.scalar('SELECT count(*) FROM ('+sql+')',params);
  const rows=db.all(sql+' ORDER BY '+order+' LIMIT @limit OFFSET @offset',{...params,limit,offset});
  if(kind==='Balances')for(const row of rows)Object.assign(row,db.balance(Number(row.employee),Number(row.type),String(row.asOf)));
  if(requests)for(const row of rows)if(row.status==='Approved')row.returnDate=this.returnDate(Number(row.employee),String(row.end),Number(row.type));
  return {rows,total};
 }
 calendar(query:Filter):m.Result{
  if(!query.from||!query.to||distance(query.from,query.to)>92)stop('Choose a calendar period up to 93 days.');
  const {params,where}=this.filters(query,'d.date','d.date','d',true);
  const rows=this.db.all(`SELECT d.date,'Absence' activity,r.id,e.full_name name,e.id employee,t.name leaveType,r.status,d.part,d.units,d.department,d.site,
  EXISTS(SELECT 1 FROM leave_days other JOIN leave_requests coworker ON coworker.id=other.request WHERE other.date=d.date AND other.units>0 AND coworker.status='Approved' AND coworker.employee<>e.id AND (other.site=d.site OR other.department=d.department) AND (other.part=d.part OR other.part='Full' OR d.part='Full')) staffingWarning
  ${requestSource} JOIN leave_days d ON d.request=r.id ${where} AND d.units>0 AND r.status IN ('Pending','Approved') ORDER BY d.date,e.full_name,r.id LIMIT 1001`,params);
  if(!query.status||query.status==='Approved'){
    const candidates=this.filters({...query,from:shift(query.from,-120),to:query.to,status:'Approved'},'r.end','r.end','j',true);
    for(const row of this.db.all('SELECT r.id,r.type,e.id employee,e.full_name name,r.end,t.name leaveType '+requestSource+rosterAt('r.end')+candidates.where,candidates.params)){
     const date=this.returnDate(Number(row.employee),String(row.end),Number(row.type));
     if(date>=query.from&&date<=query.to)rows.push({...row,date,record:'Return',activity:'Returning',status:'Approved'});
    }rows.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  }
  if(rows.length>1000)stop('Narrow calendar filters to at most 1,000 dated absences.');
  return {rows};
 }
 metrics():m.Result{
  const today=this.db.today(),end=shift(today,7),month=today.slice(0,7)+'-01';
  const approved="FROM leave_days d JOIN leave_requests r ON r.id=d.request WHERE r.status='Approved' AND d.units>0 AND ";
  const returns=new Set<number>();
  for(const row of this.db.all<{employee:number;end:string;type:number}>("SELECT DISTINCT employee,end,type FROM leave_requests WHERE status='Approved' AND end BETWEEN ? AND ?",shift(today,-120),end)){
    const next=this.returnDate(row.employee,row.end,row.type);if(next>=today&&next<=end)returns.add(row.employee);
  }
  const rows:m.Row[]=[{metric:'Employees on approved leave today',value:this.db.scalar('SELECT count(DISTINCT r.employee) '+approved+'d.date=?',today)},
   {metric:'Pending requests',value:this.db.scalar("SELECT count(*) FROM leave_requests WHERE status='Pending'")},
   {metric:'Upcoming approved requests (30 days)',value:this.db.scalar("SELECT count(*) FROM leave_requests WHERE status='Approved' AND start>? AND start<=?",today,shift(today,30))},
   {metric:'Employees returning within seven days',value:returns.size}];
  for(const group of ['Departments','Sites'] as const)for(const row of this.report(group,m.filter.parse({from:month,to:today}),1000).rows)rows.push({metric:group+' · '+row.unit+' (days this month)',value:Number(row.units)/m.DAY});
  return {rows};
 }
 profile(employee:number):m.Result{
  const q=m.filter.parse({employee});
  return {rows:[...this.db.all("SELECT v.name policy,a.start,a.end,a.type,'Policy' record FROM leave_assignments a JOIN leave_versions v ON v.id=a.version WHERE employee=?",employee),
    ...this.report('Balances',q).rows.map(row=>({...row,record:'Balance'})),...this.report('Requests',q).rows.map(row=>({...row,record:'Request'})),
    ...this.report('Transactions',q).rows.map(row=>({...row,record:'Ledger'})),
    ...this.db.all("SELECT p.period,p.due,p.units,p.outcome,'Accrual' record FROM accrual_runs p JOIN leave_assignments a ON a.id=p.assignment WHERE a.employee=? ORDER BY due DESC LIMIT 50",employee),
    ...this.db.all("SELECT l.request,l.document,'Supporting document' record FROM leave_documents l JOIN leave_requests r ON r.id=l.request WHERE r.employee=? ORDER BY r.id DESC LIMIT 50",employee)]};
 }
}
