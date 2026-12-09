import {DAY,type Rules,type Row,type Result} from '../shared/leave';
import {LeaveStore,stop,type Assignment,type Version} from './leave-store';
import {periodFor,boundedDates,distance,rounded,shift,stamp} from './leave-dates';

type Task={assignment:Assignment;rules:Rules;start:string;end:string;cycle:string;due:string;kind:'grant'|'roll'|'expire'};
type Fraction={num:bigint;den:bigint};
function plus(left:Fraction,right:Fraction):Fraction{
 const num=left.num*right.den+right.num*left.den,den=left.den*right.den;
 let first=num,second=den;while(second){const remainder=first%second;first=second;second=remainder;}
 return {num:num/first,den:den/first};
}
const later=(...dates:string[])=>dates.sort().at(-1)!;
const earlier=(...dates:string[])=>dates.sort()[0];
export class LeaveAccrual{
 constructor(readonly db:LeaveStore){}
 private tasks(through:string){
  const tasks:Task[]=[];
  for(const assignment of this.db.all<Assignment>('SELECT * FROM leave_assignments ORDER BY employee,type,start')){
   const version:Version=this.db.version(assignment.version);if(!version.confirmed)continue;
   const rules:Rules=JSON.parse(version.rules);
   const hire=this.db.one<{commencement:string}>('SELECT commencement FROM personnel WHERE employee=?',assignment.employee)?.commencement;
   if(!hire)continue;
   const opening=this.db.one<{effective:string}>("SELECT effective FROM leave_ledger WHERE employee=? AND type=? AND kind='Opening'",assignment.employee,assignment.type)?.effective;
   const first=later(assignment.start,hire,opening?shift(opening,1):hire);
   const final=earlier(assignment.end||through,through);
   for(let cursor=first;cursor<=final;){
    const period=periodFor(cursor,hire,rules);
    const task={assignment,rules,...period};
    if(period.cycle>=first&&period.cycle<=final&&rules.carryLimit!==null&&
      this.db.scalar("SELECT count(*) FROM leave_assignments WHERE employee=? AND type=? AND start<? AND (end='' OR end>=?)",assignment.employee,assignment.type,period.cycle,shift(period.cycle,-1))){
      if(cursor===period.cycle){
       tasks.push({...task,due:period.cycle,kind:'roll'});
       if(rules.expiryDays!==null&&shift(period.cycle,rules.expiryDays)<=through)tasks.push({...task,due:shift(period.cycle,rules.expiryDays),kind:'expire'});
      }
    }
    const end=earlier(period.end,assignment.end||period.end);
    const due=rules.timing==='Period start'?later(first,period.start):rules.timing==='Following day'?shift(end,1):end;
    if(rules.method!=='Manual'&&due<=through&&!this.db.scalar('SELECT count(*) FROM accrual_runs WHERE assignment=? AND period=?',assignment.id,period.start))tasks.push({...task,due,kind:'grant'});
    cursor=shift(period.end,1);
   }
  }
  function rank(task:Task){return task.kind==='expire'?0:task.kind==='roll'?2:task.rules.timing==='Following day'?1:3;}
  return tasks.sort((left,right)=>left.due.localeCompare(right.due)||rank(left)-rank(right)||left.assignment.id-right.assignment.id);
 }
 private apply(task:Task,rows:Row[]){
  const db=this.db,{employee,type,version,id}=task.assignment,{rules,due}=task;
  const key='cycle:'+employee+':'+type+':'+task.cycle,tag=key+':'+task.kind;
  if(task.kind!=='grant'){
   if(db.scalar('SELECT count(*) FROM leave_ledger WHERE source=?',tag))return;
   if(task.kind==='roll'){
    const closing=Math.max(0,db.posted(employee,type,shift(due,-1))+db.scalar("SELECT sum(l.units) FROM leave_ledger l JOIN accrual_runs a ON l.source='accrual:'||a.assignment||':'||a.period WHERE l.employee=? AND l.type=? AND a.cycle<? AND l.effective=?",employee,type,due,due));
    const retained=Math.min(closing,rules.carryLimit!);
    db.ledger(employee,type,due,'Cycle close',-closing,tag,'Cycle closing balance',version);
    db.ledger(employee,type,due,'Carry-forward',retained,key+':carry','Confirmed carry-forward rule',version);
    rows.push({employee,type,effective:due,operation:'Carry-forward',units:retained});
   }else{
    const carry=db.scalar('SELECT units FROM leave_ledger WHERE source=?',key+':carry');
    const used=-db.scalar("SELECT sum(units) FROM leave_ledger WHERE employee=? AND type=? AND effective>=? AND effective<? AND kind IN ('Deduction','Reversal','Encashment')",employee,type,task.cycle,due);
    const expired=Math.min(Math.max(0,carry-used),Math.max(0,db.posted(employee,type,shift(due,-1))));
    db.ledger(employee,type,due,'Expiry',-expired,tag,'Unused carry-forward expired',version);rows.push({employee,type,effective:due,operation:'Expiry',units:-expired});
   }
   return;
  }
  const opening=db.one<{effective:string}>("SELECT effective FROM leave_ledger WHERE employee=? AND type=? AND kind='Opening'",employee,type)?.effective;
  const first=later(task.start,task.assignment.start,opening?shift(opening,1):task.start);
  const last=earlier(task.end,task.assignment.end||task.end);
  const span=distance(task.start,task.end)+1;
  let weight=0;
  if(rules.timing==='Period start'){
    if(first===task.start&&db.eligible(db.job(employee,first),employee,first,rules))weight=span*DAY;
  }else{
   for(const date of boundedDates(first,last)){
    if(!db.eligible(db.job(employee,date),employee,date,rules))continue;
    const unpaid=rules.excludeUnpaid?db.scalar(`SELECT sum(d.units) FROM leave_days d JOIN leave_requests r ON r.id=d.request WHERE r.employee=? AND r.status='Approved' AND d.date=? AND json_extract(d.context,'$.paid')=0`,employee,date):0;
    weight+=DAY-Math.min(DAY,unpaid);
   }
  }
  if(!rules.prorate&&weight<span*DAY)weight=0;
  const fraction={num:BigInt(rules.annual)*BigInt(weight),den:BigInt(span*DAY*(rules.method==='Monthly'?12:1))};
  let before:Fraction={num:0n,den:1n};
  for(const row of db.all<{numerator:string;denominator:string}>('SELECT numerator,denominator FROM accrual_runs WHERE assignment=? AND cycle=?',id,task.cycle))before=plus(before,{num:BigInt(row.numerator),den:BigInt(row.denominator)});
  const after=plus(before,fraction);
  let units=rounded(after.num,after.den,rules.increment,rules.rounding)-rounded(before.num,before.den,rules.increment,rules.rounding);
  if(rules.cap!==null)units=Math.min(units,Math.max(0,rules.cap-db.posted(employee,type,due)));
  const outcome=weight===0?'Ineligible':units?'Posted':'Rounded or capped';
  db.run('INSERT INTO accrual_runs(assignment,period,due,cycle,numerator,denominator,eligible,units,outcome,created) VALUES(?,?,?,?,?,?,?,?,?,?)',id,task.start,due,task.cycle,String(fraction.num),String(fraction.den),weight,units,outcome,stamp());
  if(units)db.ledger(employee,type,due,'Accrual',units,'accrual:'+id+':'+task.start,'Confirmed '+rules.method+' policy',version);
  rows.push({employee,type,period:task.start,effective:due,operation:outcome,units});
 }
 process(through:string,preview:boolean):Result{
  if(through>this.db.today())stop('Future processing is unavailable.');
  const rows:Row[]=[];
  return this.db.raw.transaction(()=>{
   if(preview)this.db.raw.exec('SAVEPOINT entitlement_preview');
   try{for(const task of this.tasks(through))this.apply(task,rows);
     if(rows.length&&!preview)this.db.audit('accrual.process');
   }finally{if(preview)this.db.raw.exec('ROLLBACK TO entitlement_preview; RELEASE entitlement_preview');}
   return {rows:rows.slice(0,500),total:rows.length,message:rows.length+' processing outcomes'+(preview?' in preview.':' recorded.')};
  }).immediate();
 }
}
