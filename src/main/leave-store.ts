import {randomUUID} from 'node:crypto';
import type {z} from 'zod';
import type Database from 'better-sqlite3';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import {sqliteTable,integer,text} from 'drizzle-orm/sqlite-core';
import {Personnel,PersonnelError} from './personnel';
import * as m from '../shared/leave';
import {stamp} from './leave-dates';

const types=sqliteTable('leave_types',{id:integer().primaryKey(),name:text().notNull(),settings:text().notNull(),active:integer().notNull()});
export function stop(message:string):never{throw new PersonnelError(message);}
export type Version={id:number;type:number;name:string;start:string;end:string;confirmed:number;rules:string;type_rules:string};
export type Assignment={id:number;employee:number;type:number;version:number;start:string;end:string};
export type Job={status:string;department:number|null;site:number|null;position:number|null};
export class LeaveStore{
 readonly raw:Database.Database;
 constructor(readonly personnel:Personnel,readonly today=()=>personnel.today()){this.raw=personnel.raw;}
 one<T>(sql:string,...params:unknown[]){return this.raw.prepare(sql).get(...params) as T|undefined;}
 all<T=m.Row>(sql:string,...params:unknown[]){return this.raw.prepare(sql).all(...params) as T[];}
 scalar(sql:string,...params:unknown[]){return Number(this.raw.prepare(sql).pluck().get(...params)??0);}
 run(sql:string,...params:unknown[]){return this.raw.prepare(sql).run(...params);}
 audit(action:string,target:number|null=null){this.personnel.auth.log('leave.'+action,'leave','success',target,1);}
 version(id:number){return this.one<Version>('SELECT * FROM leave_versions WHERE id=?',id)??stop('Select a policy version.');}
 config(){
  const rows:m.Row[]=[
   ...drizzle(this.raw).select().from(types).all().map(row=>({...row,record:'Type'})),
   ...this.all("SELECT id,name,type,start,end,confirmed,rules,'Policy' record FROM leave_versions ORDER BY start DESC"),
   ...this.all("SELECT a.id,a.employee,e.full_name name,a.type,a.version,a.start,a.end,'Assignment' record FROM leave_assignments a JOIN employees e ON e.id=a.employee"),
   ...this.all("SELECT *, 'Schedule' record FROM work_schedules"),
   ...this.all("SELECT *, 'Roster' record FROM rosters"),
   ...this.all("SELECT *, 'Override' record FROM roster_exceptions"),
   ...this.all("SELECT *, 'Calendar' record FROM holiday_years"),
   ...this.all("SELECT *, 'Holiday' record FROM holidays")];
  return {rows};
 }
 saveType(value:z.output<typeof m.typeInput>){
  const params=[value.name,JSON.stringify(value.settings),+value.active];
  if(value.id){if(!this.run('UPDATE leave_types SET name=?,settings=?,active=? WHERE id=?',...params,value.id).changes)stop('Unknown type.');}
  else this.run('INSERT INTO leave_types(name,settings,active) VALUES(?,?,?)',...params);
  this.audit('type.save',value.id);return {rows:[]};
 }
 policy(value:z.output<typeof m.policy>){
  const type=this.one<{settings:string}>('SELECT settings FROM leave_types WHERE id=? AND active=1',value.type)??stop('Choose an active leave type.');
  const flags=m.typeRules.parse(JSON.parse(type.settings));
  if(value.rules.method!=='Manual'&&(!flags.tracked||!flags.accrues))stop('Enable balance tracking and accrual for this type first.');
  if(value.rules.carryLimit!==null&&!flags.carry)stop('Enable carry-forward for this type first.');
  if(this.scalar("SELECT count(*) FROM leave_versions WHERE type=? AND name=? AND start<=? AND (end='' OR end>=?)",value.type,value.name,value.end||'9999',value.start))stop('Policy versions with the same name cannot overlap.');
  const id=Number(this.run('INSERT INTO leave_versions(type,name,start,end,rules,type_rules,confirmed,actor,created) VALUES(?,?,?,?,?,?,?,1,?)',value.type,value.name,value.start,value.end,JSON.stringify(value.rules),type.settings,+value.confirmed,stamp()).lastInsertRowid);
  this.audit('policy.create',id);return {rows:[],id};
 }
 assign(value:z.output<typeof m.assignment>,commit:boolean){
  const version=this.version(value.version);
  if(!version.confirmed||value.start<version.start||version.end&&(!value.end||value.end>version.end))stop('Assignment requires a confirmed version covering the entire period.');
  const candidates=value.employee?[{id:value.employee}]:this.all<{id:number}>('SELECT e.id FROM employees e JOIN assignments a ON a.id=(SELECT x.id FROM assignments x WHERE x.employee=e.id AND x.effective<=? ORDER BY x.effective DESC,x.id DESC LIMIT 1) WHERE '+(value.site?'a.site':'a.department')+'=? ORDER BY e.id',value.start,value.site??value.department);
  if(!candidates.length)stop('No employees match this assignment.');
  const rows=candidates.map(({id})=>{
    const row=this.personnel.row(id);
    if(this.scalar("SELECT count(*) FROM leave_assignments WHERE employee=? AND type=? AND start<=? AND (end='' OR end>=?)",id,version.type,value.end||'9999',value.start))stop('Employee already has an overlapping policy assignment.');
    if(commit){this.run('INSERT INTO leave_assignments(employee,type,version,start,end) VALUES(?,?,?,?,?)',id,version.type,version.id,value.start,value.end);this.run('INSERT OR IGNORE INTO leave_accounts VALUES(?,?)',id,version.type);}
    return {employee:id,name:row.fullName,policy:version.name,start:value.start,end:value.end,method:String(JSON.parse(version.rules).method),annualDays:m.days(JSON.parse(version.rules).annual),currentDays:m.days(this.posted(id,version.type,this.today())),firstEffective:value.start};
  });if(commit)this.audit('policy.assign',version.id);return {rows};
 }
 endAssignment(id:number,end:string){
  const row=this.one<Assignment>('SELECT * FROM leave_assignments WHERE id=?',id)??stop('Unknown assignment.');
  if(end<row.start||row.end&&end>row.end||this.scalar("SELECT count(*) FROM accrual_runs WHERE assignment=? AND due>?",id,end)||this.scalar("SELECT count(*) FROM leave_days d JOIN leave_requests r ON r.id=d.request WHERE r.employee=? AND r.status='Approved' AND d.version=? AND d.date>?",row.employee,row.version,end))stop('End would invalidate recorded history.');
  this.run('UPDATE leave_assignments SET end=? WHERE id=?',end,id);this.audit('assignment.end',id);
 }
 schedule(value:z.output<typeof m.operations.schedule>){const id=Number(this.run('INSERT INTO work_schedules(name,anchor,pattern) VALUES(?,?,?)',value.name,value.anchor,value.pattern).lastInsertRowid);this.audit('schedule.create',id);return {rows:[],id};}
 site(id:number|null){if(id&&!this.scalar("SELECT count(*) FROM org_units WHERE id=? AND kind='site'",id))stop('Select a work site.');}
 roster(value:z.output<typeof m.roster>){
  this.site(value.site);
  if(this.scalar("SELECT count(*) FROM rosters WHERE employee IS ? AND site IS ? AND start<=? AND (end='' OR end>=?)",value.employee,value.site,value.end||'9999',value.start))stop('Roster assignments overlap.');
  this.run('INSERT INTO rosters(employee,site,schedule,start,end) VALUES(?,?,?,?,?)',value.employee,value.site,value.schedule,value.start,value.end);this.audit('roster.assign');
 }
 exception(value:z.output<typeof m.operations.exception>){this.run('INSERT INTO roster_exceptions VALUES(?,?,?,?) ON CONFLICT(employee,date) DO UPDATE SET working=excluded.working,reason=excluded.reason',value.employee,value.date,+value.working,value.reason);this.audit('roster.override',value.employee);}
 calendar(value:z.output<typeof m.calendar>){
  this.site(value.site);const existing=this.one<{id:number}>('SELECT id FROM holiday_years WHERE site IS ? AND year=?',value.site,value.year);
  const id=existing?.id??Number(this.run('INSERT INTO holiday_years(site,year,confirmed,source) VALUES(?,?,?,?)',value.site,value.year,+value.confirmed,value.source).lastInsertRowid);
  if(existing)this.run('UPDATE holiday_years SET confirmed=?,source=? WHERE id=?',+value.confirmed,value.source,id);
  this.audit('calendar.save',id);return {rows:[],id};
 }
 holiday(value:z.output<typeof m.holiday>){
  if(this.scalar('SELECT year FROM holiday_years WHERE id=?',value.calendar)!==Number(value.date.slice(0,4)))stop('Holiday must belong to the selected calendar year.');
  this.run('INSERT INTO holidays(calendar,date,observed,name) VALUES(?,?,?,?) ON CONFLICT(calendar,date) DO UPDATE SET observed=excluded.observed,name=excluded.name',value.calendar,value.date,value.observed,value.name);
  this.run('UPDATE holiday_years SET confirmed=0 WHERE id=?',value.calendar);this.audit('holiday.save',value.calendar);
 }
 holidayAt(site:number|null,date:string){
  const year=Number(date.slice(0,4));
  const calendar=this.one<{id:number;confirmed:number}>('SELECT id,confirmed FROM holiday_years WHERE year=? AND (site=? OR site IS NULL) ORDER BY site IS NULL LIMIT 1',year,site);
  if(!calendar?.confirmed)stop('Confirm the applicable holiday calendar for '+date);
  const holiday=this.one<{name:string;confirmed:number}>(`SELECT h.name,c.confirmed FROM holidays h JOIN holiday_years c ON c.id=h.calendar WHERE coalesce(nullif(h.observed,''),h.date)=? AND c.id=(SELECT id FROM holiday_years WHERE year=c.year AND (site=? OR site IS NULL) ORDER BY site IS NULL LIMIT 1) ORDER BY c.year DESC LIMIT 1`,date,site);
  if(holiday&&!holiday.confirmed)stop('Confirm the source calendar for the observed holiday.');
  return {calendar:calendar.id,holiday:holiday?.name??''};
 }
 job(employee:number,date:string){
  return this.one<Job>(`SELECT a.status,a.department,a.position,a.site FROM assignments a JOIN personnel p ON p.employee=a.employee WHERE a.employee=? AND p.commencement<>'' AND p.commencement<=? AND a.effective<=? ORDER BY a.effective DESC,a.id DESC LIMIT 1`,employee,date,date);
 }
 eligible(job:Job|undefined,employee:number,date:string,rules:m.Rules){
  if(!job||!rules.statuses.some(status=>status===job.status))return false;
  if(!rules.contract)return true;
  const contract=this.one<{type:string;expiry:string}>('SELECT type,expiry FROM contracts WHERE employee=? AND start<=? ORDER BY start DESC LIMIT 1',employee,date);
  return !!contract&&contract.type===rules.contract&&(!contract.expiry||contract.expiry>=date);
 }
 assigned(employee:number,type:number,date:string){return this.one<Version>("SELECT v.* FROM leave_assignments a JOIN leave_versions v ON v.id=a.version WHERE a.employee=? AND a.type=? AND a.start<=? AND (a.end='' OR a.end>=?) AND v.confirmed=1",employee,type,date,date)??stop('No confirmed leave policy covers this date.');}
 ledger(employee:number,type:number,effective:string,kind:string,units:number,source:string,reason:string,version:number|null=null,request:number|null=null){
  this.run('INSERT INTO leave_ledger(employee,type,effective,kind,units,source,reason,version,request,actor,created) VALUES(?,?,?,?,?,?,?,?,?,1,?)',employee,type,effective,kind,units,source,reason,version,request,stamp());
 }
 posted(employee:number,type:number,date:string){return this.scalar('SELECT sum(units) FROM leave_ledger WHERE employee=? AND type=? AND effective<=?',employee,type,date);}
 balance(employee:number,type:number,date:string){
  if(!this.scalar('SELECT count(*) FROM leave_accounts WHERE employee=? AND type=?',employee,type))stop('No leave account exists for this employee and type.');
  const posted=this.posted(employee,type,date);
  const future=this.scalar("SELECT sum(units) FROM leave_ledger WHERE employee=? AND type=? AND effective>? AND kind IN ('Deduction','Reversal')",employee,type,date);
  const pending=this.scalar("SELECT sum(units) FROM leave_requests WHERE employee=? AND type=? AND status='Pending'",employee,type);
  return {employee,type,asOf:date,posted,futureCommitments:future ? -future : 0,pending,projected:posted+future};
 }
 post(value:z.output<typeof m.posting>){
  const version=this.assigned(value.employee,value.type,value.effective);
  if(!JSON.parse(version.type_rules).tracked)stop('This policy has no tracked balance.');
  if(value.effective>this.today()||(!value.units&&value.kind!=='Opening')||value.kind==='Manual allocation'&&value.units<0||value.kind==='Encashment'&&value.units>=0)stop('Check the effective date and signed amount.');
  if(value.kind==='Opening'&&this.scalar("SELECT count(*) FROM leave_ledger WHERE employee=? AND type=? AND (kind='Opening' OR effective<=?)",value.employee,value.type,value.effective))stop('An opening must precede existing postings and can only be entered once.');
  if(value.units<0&&!JSON.parse(version.type_rules).negative){
   let balance=this.posted(value.employee,value.type,value.effective)+value.units;
   if(balance<0)stop('Negative balances are disabled.');
   for(const row of this.all<{delta:number}>('SELECT sum(units) delta FROM leave_ledger WHERE employee=? AND type=? AND effective>? GROUP BY effective ORDER BY effective',value.employee,value.type,value.effective)){
    balance+=row.delta;if(balance<0)stop('Adjustment would consume an approved commitment.');
   }
  }
  this.ledger(value.employee,value.type,value.effective,value.kind,value.units,randomUUID(),value.reason,version.id);
  this.audit('balance.post',value.employee);
 }
}
