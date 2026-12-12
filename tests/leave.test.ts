import {beforeEach,afterEach,it,expect} from 'vitest';
import Database from 'better-sqlite3';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {migration,migrate} from '../src/main/migrations';
import {personnelMigration} from '../src/main/personnel-migration';
import {openDb} from '../src/main/db';
import {Foundation} from '../src/main/foundation';
import {Personnel} from '../src/main/personnel';
import {registration} from '../src/shared/personnel';
import * as m from '../src/shared/leave';
import {LeaveStore} from '../src/main/leave-store';
import {LeaveRequests} from '../src/main/leave-requests';
import {LeaveAccrual} from '../src/main/leave-accrual';
import {LeaveReports} from '../src/main/leave-reports';
import {importLeave} from '../src/main/leave-import';
import {periodFor} from '../src/main/leave-dates';

const day=m.DAY,base:m.Rules={method:'Manual',annual:0,cycle:'Calendar year',timing:'Period end',prorate:true,rounding:'Nearest',increment:1,carryLimit:null,expiryDays:null,cap:null,statuses:['Active'],contract:'',excludeUnpaid:false,holidays:'Count rostered holidays'};
let db:LeaveStore,req:LeaveRequests,accrual:LeaveAccrual,employee:number;
const type=1;
beforeEach(()=>{
 const raw=new Database(':memory:');migrate(raw);raw.exec("INSERT INTO users VALUES(1,'Synthetic','fixture','fixture',1)");
 db=new LeaveStore(new Personnel(new Foundation(raw)),()=> '2025-03-15');req=new LeaveRequests(db);accrual=new LeaveAccrual(db);
 employee=db.personnel.create(registration.parse({employeeNo:'FICT',personal:{firstName:'Synthetic',surname:'Employee'},assignment:{},commencement:'2024-01-01'}));
 db.saveType({name:'Example',active:true,settings:{description:'Fixture',paid:true,tracked:true,accrues:true,approval:true,document:false,minimum:0,maximum:90*day,half:true,negative:false,carry:true}});
});
afterEach(()=>db.raw.close());
function policy(rules:Partial<m.Rules>={},start='2024-01-01',end=''){
 const {id:version}=db.policy({type,name:'Example',confirmed:true,start,end,rules:{...base,...rules}});
 db.assign(m.assignment.parse({version,employee,start,end}),true);return version;
}
function roster(pattern:string){const {id:schedule}=db.schedule({name:'Synthetic roster',anchor:'2024-01-01',pattern});db.roster(m.roster.parse({schedule,employee,start:'2024-01-01'}));}
function opening(units=10*day,effective='2024-01-01'){db.post({employee,type,effective,units,kind:'Opening',reason:'Synthetic reference'});}
const input=(start:string,end=start,part:'Full'|'AM'|'PM'='Full')=>m.request.parse({employee,type,start,end,part,requested:'2025-03-01',reason:'Private example'});
function decide(id:number,action:'Approve'|'Cancel'){const preview=req.detail(id).token??'';return db.raw.transaction(()=>req.decide({request:id,action,reason:'Private decision',officer:'Fictional officer',preview})).immediate();}
it('preserves a populated schema v2 record and takes a recovery snapshot',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'baroju-leave-')),file=join(dir,'legacy');try{
 const legacy=new Database(file);legacy.exec(migration+"INSERT INTO employees VALUES(71,'FICT','Synthetic Example','Test','Demo');"+personnelMigration+"INSERT INTO migrations VALUES(1,'fixture'),(2,'fixture'); PRAGMA user_version=2");legacy.close();
 const upgraded=(await openDb(file)).raw;try{expect(upgraded.pragma('user_version',{simple:true})).toBe(6);expect(upgraded.prepare('SELECT employee FROM personnel').pluck().get()).toBe(71);expect(upgraded.prepare('SELECT count(*) FROM leave_types').pluck().get()).toBe(0);expect(readdirSync(dir).some(n=>n.includes('before-v3'))).toBe(true);}finally{upgraded.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
it('requires confirmation and rejects overlapping effective assignments',()=>{
 const {id:version}=db.policy({name:'Draft',type,start:'2024-01-01',end:'',confirmed:false,rules:base});
 expect(()=>db.assign(m.assignment.parse({version,employee,start:'2024-01-01'}),true)).toThrow('confirmed');
 const id=policy();expect(()=>db.assign(m.assignment.parse({version:id,employee,start:'2024-06-01'}),true)).toThrow('overlap');
 expect(()=>policy({},'2025-01-01')).toThrow('overlap');
});
it('catches up monthly with cumulative rounding, preserving posted periods across retries',()=>{
 policy({method:'Monthly',annual:day,increment:1000});expect(accrual.process('2024-12-31',true).total).toBe(12);
 expect(db.posted(employee,type,'2024-12-31')).toBe(0);expect(accrual.process('2024-12-31',false).total).toBe(12);
 expect(db.posted(employee,type,'2024-12-31')).toBe(day);expect(accrual.process('2024-12-31',false).total).toBe(0);
 expect(()=>accrual.process('2026-01-01',false)).toThrow('Future');
});
it('prorates leap-year annual grants and respects termination',()=>{
 policy({method:'Annual',annual:366*day});db.run("INSERT INTO assignments(employee,effective,status) VALUES(?,'2024-03-01','Terminated')",employee);
 accrual.process('2024-12-31',false);expect(db.posted(employee,type,'2024-12-31')).toBe(60*day);
 expect(periodFor('2025-02-28','2024-02-29',{...base,cycle:'Anniversary'}).cycle).toBe('2025-02-28');
});
it('posts capped carry and unused tranche expiry once across year end',()=>{
 policy({carryLimit:3*day,expiryDays:10});opening();accrual.process('2025-01-15',false);
 expect(db.posted(employee,type,'2024-12-31')).toBe(10*day);expect(db.posted(employee,type,'2025-01-01')).toBe(3*day);expect(db.posted(employee,type,'2025-01-11')).toBe(0);
 expect(accrual.process('2025-01-15',false).total).toBe(0);
});
it.each([['1111100',5],['1111110',6],['1100',4]] as const)('counts actual roster %s, including rest days', (pattern,count)=>{
 policy();roster(pattern);expect(req.calculate(input('2024-01-01','2024-01-07')).units).toBe(count*day);
});
it('requires a roster and verified holiday year, preserves explicit date overrides',()=>{
 policy({holidays:'Exclude verified holidays'});expect(()=>req.calculate(input('2024-01-01'))).toThrow('roster');roster('1111100');
 const {id:calendar}=db.calendar({site:null,year:2024,source:'Fixture only',confirmed:true});db.holiday({calendar,date:'2024-01-01',observed:'2024-01-02',name:'Example'});
 expect(()=>req.calculate(input('2024-01-01'))).toThrow('Confirm');
 db.calendar({site:null,year:2024,source:'Fixture only',confirmed:true});
 db.exception({employee,date:'2024-01-06',working:true,reason:'Synthetic shift'});
 expect(req.calculate(input('2024-01-01','2024-01-07')).units).toBe(5*day);
});
it('atomically approves future half days, rejects overlaps and reverses once',()=>{
 policy();opening();roster('1111111');const id=req.create(input('2025-03-18',undefined,'AM'),'Pending').id;
 expect(db.balance(employee,type,'2025-03-15')).toMatchObject({posted:10*day,futureCommitments:0,pending:day/2});
 expect(()=>req.calculate(input('2025-03-18'))).toThrow('Overlapping');expect(req.calculate(input('2025-03-18',undefined,'PM')).units).toBe(day/2);
 db.raw.exec("CREATE TRIGGER simulate_failure BEFORE UPDATE OF status ON leave_requests BEGIN SELECT RAISE(ABORT,'fixture'); END");
 expect(()=>decide(id,'Approve')).toThrow();expect(db.scalar('SELECT count(*) FROM leave_ledger WHERE request=?',id)).toBe(0);db.raw.exec('DROP TRIGGER simulate_failure');
 decide(id,'Approve');expect(()=>decide(id,'Approve')).toThrow();expect(db.balance(employee,type,'2025-03-15')).toMatchObject({futureCommitments:day/2,projected:9.5*day,pending:0});
 const calendar=new LeaveReports(db).calendar(m.filter.parse({from:'2025-03-01',to:'2025-03-31'}));
 expect(calendar.rows.some(r=>r.record==='Return')).toBe(true);expect(JSON.stringify(calendar)).not.toContain('Private');
 decide(id,'Cancel');expect(()=>decide(id,'Cancel')).toThrow();expect(db.posted(employee,type,'2025-03-30')).toBe(10*day);
 expect(JSON.stringify(db.all('SELECT * FROM audit'))).not.toContain('Private');
});
it('rejects approval without entitlement and preserves pending status',()=>{
 policy();roster('1');const id=req.create(input('2024-12-31','2025-01-02'),'Pending').id;
 expect(()=>decide(id,'Approve')).toThrow('Insufficient');expect(req.record(id).status).toBe('Pending');
});
it('limits grants to effective versions and catches up across a rate change',()=>{
 policy({method:'Monthly',annual:12*day},'2024-01-01','2024-01-31');
 policy({method:'Monthly',annual:24*day},'2024-02-01','2024-02-29');
 accrual.process('2024-02-29',false);expect(db.posted(employee,type,'2024-01-31')).toBe(day);
 expect(db.posted(employee,type,'2024-02-29')).toBe(3*day);expect(accrual.process('2024-03-31',false).total).toBe(0);
});
it('honours cross-year substitute holidays and two complementary approved half days',()=>{
 policy({holidays:'Exclude verified holidays'});opening();roster('1');
 const previous=db.calendar({year:2024,site:null,confirmed:false,source:'Example verified list'}).id;
 db.holiday({calendar:previous,date:'2024-12-31',observed:'2025-01-01',name:'Synthetic holiday'});
 for(const year of [2024,2025])db.calendar({year,site:null,confirmed:true,source:'Example verified list'});
 expect(req.calculate(input('2024-12-31','2025-01-01')).units).toBe(day);
 for(const part of ['AM','PM'] as const)decide(req.create(input('2025-01-02',undefined,part),'Pending').id,'Approve');
 expect(new LeaveReports(db).returnDate(employee,'2024-12-31',type)).toBe('2025-01-03');
});
it('rejects duplicate decisions, supports draft submission and records rejection without a deduction',()=>{
 policy();roster('1');const {id}=req.create(input('2024-05-01'),'Draft');
 req.decide({request:id,action:'Submit',preview:'',reason:'',officer:''});expect(()=>req.decide({request:id,action:'Reject',preview:'',reason:'',officer:''})).toThrow('reason');
 req.decide({request:id,action:'Reject',preview:'',reason:'Fictional decision',officer:''});
 expect(req.record(id).status).toBe('Rejected');expect(db.scalar('SELECT count(*) FROM leave_ledger')).toBe(0);
});
it('posts annual advance entitlement only when the cycle starts',()=>{
 policy({method:'Annual',annual:7*day,timing:'Period start',prorate:false},'2025-01-01');
 expect(accrual.process('2024-12-31',false).total).toBe(0);accrual.process('2025-01-01',false);
 expect(db.posted(employee,type,'2025-01-01')).toBe(7*day);
});
it('returns each filtered report, employee history and redacted report projections',()=>{
 policy();opening();roster('1');decide(req.create(input('2024-04-08'),'Pending').id,'Approve');
 const reports=new LeaveReports(db),filter=m.filter.parse({employee,to:'2024-12-31'});
 for(const kind of m.reportKind.options){
  const result=reports.report(kind,filter,10001,0);
  expect(result.rows.length).toBeGreaterThan(0);expect(JSON.stringify(result)).not.toContain('Private');
 }
 expect(reports.profile(employee).rows.some(row=>row.record==='Ledger')).toBe(true);
});
it('previews imports without writes and rolls the entire duplicate batch back',()=>{
 policy();const header=['employeeNo','leaveType','effective','days','source'],row=['FICT','Example','2024-01-01','3.125','Synthetic ledger'];
 expect(importLeave(db,'Opening',null,[header,row],false).total).toBe(1);expect(db.posted(employee,type,'2025-03-15')).toBe(0);
 expect(()=>importLeave(db,'Opening',null,[header,row,row],true)).toThrow();expect(db.posted(employee,type,'2025-03-15')).toBe(0);
 importLeave(db,'Opening',null,[header,row],true);expect(importLeave(db,'Opening',null,[header,row],false).rows[0].error).toBeTruthy();expect(db.posted(employee,type,'2025-03-15')).toBe(3125000);
});
