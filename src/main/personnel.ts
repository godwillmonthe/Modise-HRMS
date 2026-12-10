import type {z} from 'zod';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import {employees} from './db';
import {Foundation} from './foundation';
import * as model from '../shared/personnel';
import type {Register,Row,Unit,DataRow,Profile,Amount} from '../shared/personnel';

export class PersonnelError extends Error {}
export function reject(message:string):never{throw new PersonnelError(message);}
const registerSQL=`SELECT e.id,e.employee_no employeeNo,e.full_name fullName,coalesce(d.name,'') department,
 CASE WHEN a.id IS NULL THEN e.position ELSE coalesce(p.name,'') END position,
 CASE WHEN a.id IS NULL THEN e.site ELSE coalesce(s.name,'') END site,coalesce(a.status,'Unconfirmed') status,
 coalesce(n.commencement,'') commencement,coalesce(c.expiry,'') expiry,
 CASE WHEN c.expiry IS NULL OR c.expiry='' THEN '' WHEN c.expiry<@today THEN 'Expired'
 WHEN c.expiry<=date(@today,'+30 days') THEN 'Due soon' ELSE '' END expiryFlag,
 CASE WHEN a.status='Probation' THEN coalesce(c.probation,'') ELSE '' END probation,
 coalesce(n.archived,0) archived,a.department departmentId,a.position positionId,a.site siteId,a.manager,(SELECT full_name FROM employees WHERE id=a.manager) managerName
 FROM employees e LEFT JOIN personnel n ON n.employee=e.id
 LEFT JOIN assignments a ON a.id=(SELECT max(x.id) FROM assignments x WHERE x.employee=e.id)
 LEFT JOIN org_units d ON d.id=a.department LEFT JOIN org_units p ON p.id=a.position LEFT JOIN org_units s ON s.id=a.site
 LEFT JOIN contracts c ON c.id=(SELECT x.id FROM contracts x WHERE x.employee=e.id AND x.start<=@today ORDER BY x.start DESC LIMIT 1)`;
const live=(status:string)=>status==='Active'||status==='Probation';
const previousDay=(date:string)=>new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
export class Personnel {
  readonly raw;
  constructor(readonly auth:Foundation){this.raw=auth.raw;}
  today(){
    const parts=new Intl.DateTimeFormat('en',{timeZone:this.auth.settings().timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    return ['year','month','day'].map(key=>parts.find(part=>part.type===key)!.value).join('-');
  }
  row(employee:number){
    const row=this.raw.prepare(registerSQL+' WHERE e.id=@employee').get({employee,today:this.today()}) as Row|undefined;
    return row??reject('Employee not found.');
  }
  private writable(employee:number){const row=this.row(employee);if(row.archived)reject('Restore the archived record first.');return row;}
  masters(){return {units:this.raw.prepare('SELECT * FROM org_units ORDER BY kind,name').all() as Unit[],
    sequence:this.raw.prepare('SELECT prefix,width,next FROM employee_sequence').get() as z.output<typeof model.sequence>};}
  saveMaster(value:z.output<typeof model.master>){
    this.raw.transaction(()=>{
      if(this.raw.prepare('SELECT 1 FROM org_units WHERE kind=? AND name=? AND id<>?').get(value.kind,value.name,value.id??0))reject('This organisational name already exists.');
      if(value.id){if(!this.raw.prepare('UPDATE org_units SET name=?,active=? WHERE id=? AND kind=?').run(value.name,+value.active,value.id,value.kind).changes)reject('Unknown organisational record.');}
      else this.raw.prepare('INSERT INTO org_units(kind,name,active) VALUES(?,?,?)').run(value.kind,value.name,+value.active);
      this.auth.log('organisation.save',value.kind,'success',value.id??null);
    })();
  }
  numbering(value:z.output<typeof model.sequence>){this.raw.transaction(()=>{this.raw.prepare('UPDATE employee_sequence SET prefix=@prefix,width=@width,next=@next').run(value);this.auth.log('numbering.change','employee');})();}
  duplicate(number:string){return !!number&&!!this.raw.prepare('SELECT 1 FROM employees WHERE employee_no=? COLLATE NOCASE').get(number);}
  identity(value:z.output<typeof model.personal>,employee=0){
    if(value.dob && value.dob>this.today())reject('Birth date cannot be in the future.');
    if(value.identityNumber&&this.raw.prepare('SELECT 1 FROM personnel WHERE employee<>? AND identityType=? AND identityNumber=? COLLATE NOCASE').get(employee,value.identityType,value.identityNumber))reject('Identification already belongs to a record. Review it before continuing.');
  }
  private number(){
    const {prefix,width,next}=this.masters().sequence;
    let candidate=next;
    while(this.duplicate(prefix+String(candidate).padStart(width,'0')))candidate++;
    if(candidate>999999999)reject('Number sequence exhausted.');
    this.raw.prepare('UPDATE employee_sequence SET next=?').run(candidate+1);
    return prefix+String(candidate).padStart(width,'0');
  }
  validateManager(employee:number,manager:number|null,start:string,end?:string,changed=true){
    if(manager===null)return;
    if(changed&&this.row(manager).archived)reject('Select a current reporting manager.');
    const dates=this.raw.prepare("SELECT DISTINCT effective FROM assignments WHERE effective>? AND (? IS NULL OR effective<?) ORDER BY effective").pluck().all(start,end??null,end??null) as string[];
    const lookup=this.raw.prepare('SELECT manager,status FROM assignments WHERE employee=? AND effective<=? ORDER BY effective DESC,id DESC LIMIT 1');
    for(const at of [start,...dates]){
      let parent:number|null=manager;
      const seen=new Set([employee]);
      while(parent!==null){
        if(seen.has(parent))reject('This reporting relationship would create a cycle on '+at+'.');
        seen.add(parent);
        const link=lookup.get(parent,at) as {manager:number|null;status:string}|undefined;
        if(changed && at===start && parent===manager && (!link||!live(link.status)))reject('The manager needs an active assignment on '+at+'.');
        parent=link?.manager??null;
      }
    }
  }
  private assign(employee:number,effective:string,value:z.output<typeof model.assignment>,status:string,old?:Row){
    for(const kind of model.kinds){
      const unit=value[kind];if(unit!==null&&unit!==old?.[kind==='department'?'departmentId':kind==='position'?'positionId':'siteId']&&!this.raw.prepare('SELECT 1 FROM org_units WHERE id=? AND kind=? AND active=1').get(unit,kind))reject('Select active organisational records.');
    }
    this.validateManager(employee,value.manager,effective||this.row(employee).commencement);
    this.raw.prepare('INSERT INTO assignments(employee,effective,department,position,site,manager,status) VALUES(@employee,@effective,@department,@position,@site,@manager,@status)').run({employee,effective,...value,status});
  }
  private contract(employee:number,value:z.output<typeof model.contract>){
    this.raw.prepare('INSERT INTO contracts(employee,type,start,expiry,probation) VALUES(@employee,@type,@start,@expiry,@probation)').run({employee,...value});
  }
  private details(employee:number,value:z.output<typeof model.personal>){
    this.identity(value,employee);
    this.raw.prepare('UPDATE personnel SET firstName=@firstName,middleNames=@middleNames,surname=@surname,preferredName=@preferredName,dob=@dob,nationality=@nationality,identityType=@identityType,identityNumber=@identityNumber,phone=@phone,email=@email,address=@address WHERE employee=@employee').run({employee,...value});
    this.raw.prepare('UPDATE employees SET full_name=? WHERE id=?').run([value.firstName,value.middleNames,value.surname].filter(Boolean).join(' '),employee);
  }
  personal(employee:number,value:z.output<typeof model.personal>){this.writable(employee);this.raw.transaction(()=>{this.details(employee,value);this.auth.log('employee.personal','employee','success',employee);})();}
  contact(employee:number,value:z.output<typeof model.contact>){this.writable(employee);this.raw.transaction(()=>{this.raw.prepare('INSERT OR REPLACE INTO contacts VALUES(@employee,@name,@relationship,@phone,@alternative)').run({employee,...value});this.auth.log('employee.contact','employee','success',employee);})();}
  private event(employee:number,effective:string,action:string,reason:string){
    this.raw.prepare('INSERT INTO events(employee,effective,action,reason,created) VALUES(?,?,?,?,?)').run(employee,effective,action,reason,new Date().toISOString());
    this.auth.log('employee.'+action.toLowerCase().replaceAll(' ','-'),'employee','success',employee);
  }
  create(input:Register){
    return this.raw.transaction(()=>{
      if(input.commencement>this.today())reject('Commencement must be today or earlier.');
      if(input.assignmentDate&&(input.assignmentDate<input.commencement||input.assignmentDate>this.today()))reject('Check the initial assignment date.');
      const employeeNo=input.employeeNo||this.number();if(this.duplicate(employeeNo))reject('Employee number already exists.');
      const {id}=drizzle(this.raw).insert(employees).values({employeeNo,fullName:input.personal.firstName,position:'',site:''}).returning({id:employees.id}).get();
      this.raw.prepare('INSERT INTO personnel(employee,commencement) VALUES(?,?)').run(id,input.commencement);
      this.details(id,input.personal);this.assign(id,input.assignmentDate||input.commencement,input.assignment,input.status);
      if(input.contract)this.contract(id,input.contract);
      if(input.pay)this.compensation(id,input.pay);if(input.contact)this.contact(id,input.contact);
      this.event(id,input.commencement,'Initial employment','Registration');return id;
    }).immediate();
  }
  archive(employee:number,archived:boolean,reason:string){this.raw.transaction(()=>{
    if(Boolean(this.row(employee).archived)===archived)reject('Record already in this state.');
    this.raw.prepare('UPDATE personnel SET archived=? WHERE employee=?').run(+archived,employee);
    this.event(employee,this.today(),archived?'Archive':'Restore',reason);
  })();}
  lifecycle(input:z.output<typeof model.lifecycle>){
    this.raw.transaction(()=>{
      const row=this.writable(input.employee),{employee,effective,action,reason}=input;
      const latest=this.raw.prepare('SELECT max(effective) FROM assignments WHERE employee=?').pluck().get(employee) as string|null;
      const earliest=[latest??'',row.commencement].sort().at(-1)||'0001-01-01';
      if(effective>this.today()||effective<earliest)reject('Choose an effective date from '+earliest+' through '+this.today()+'. Future employment changes are not supported.');
      let status=row.status;
      if(action==='Initial employment'){if(status!=='Unconfirmed')reject('Employment already recorded.');status='Active';
        this.raw.prepare("UPDATE personnel SET commencement=? WHERE employee=? AND commencement=''").run(effective,employee);}
      else if(action==='Re-employment'){if(live(status)||status==='Unconfirmed')reject('Choose a former employee.');status='Active';}
      else if(!live(status))reject('Confirm employment or record re-employment first.');
      if(action==='Probation confirmation'){if(status!=='Probation')reject('Employee is not on probation.');status='Active';}
      if(action==='Resignation')status='Resigned';if(action==='Termination')status='Terminated';if(action==='Retirement')status='Retired';
      if(action==='Contract renewal'&&!input.contract)reject('Enter the renewed contract.');
      if(input.contract && input.contract.start>this.today())reject('Contract changes may start on or before '+this.today()+'. Future renewals are unsupported.');
      if(action==='Contract renewal'&&input.contract?.start!==effective)reject('Use the renewed contract start as the effective date, within '+earliest+' through '+this.today()+'.');
      if(input.contract){const latestStart=this.raw.prepare('SELECT max(start) FROM contracts WHERE employee=?').pluck().get(employee) as string|null;
        if(latestStart && input.contract.start<=latestStart)reject('Renewal must follow the previous contract start.');this.contract(employee,input.contract);}
      const assignment=input.assignment??{department:row.departmentId,position:row.positionId,site:row.siteId,manager:row.manager};
      if(action==='Department transfer'&&assignment.department===row.departmentId||action==='Work-site transfer'&&assignment.site===row.siteId||action==='Position change'&&assignment.position===row.positionId)reject('Select the new assignment.');
      this.assign(employee,effective,assignment,status,row);this.event(employee,effective,action,reason);
    })();
  }
  compensation(employee:number,value:z.output<typeof model.pay>){
    this.writable(employee);this.raw.transaction(()=>{
      const prior=this.raw.prepare('SELECT id,start,end FROM pay_rates WHERE employee=? AND start<=? ORDER BY start DESC LIMIT 1').get(employee,value.start) as {id:number;start:string;end:string}|undefined;
      const next=this.raw.prepare('SELECT min(start) FROM pay_rates WHERE employee=? AND start>?').pluck().get(employee,value.start) as string|null;
      if(prior&&(prior.start===value.start||prior.end&&prior.end>=value.start)||next&&value.end&&value.end>=next)reject('Compensation periods overlap.');
      if(prior&&!prior.end)this.raw.prepare('UPDATE pay_rates SET end=? WHERE id=?').run(previousDay(value.start),prior.id);
      const end=value.end||(next?previousDay(next):'');
      const rate=this.raw.prepare('INSERT INTO pay_rates(employee,start,end,basic,currency,reason) VALUES(?,?,?,?,?,?)').run(employee,value.start,end,value.basic,value.currency,value.reason).lastInsertRowid;
      for(const allowance of value.allowances)this.raw.prepare('INSERT INTO allowances(rate,name,amount) VALUES(?,?,?)').run(rate,allowance.name,allowance.amount);
      this.auth.log('employee.compensation','employee','success',employee);
    })();
  }
  asOf(employee:number,date:string):Amount|null{
    const rate=this.raw.prepare("SELECT id,start,end,basic,currency,reason FROM pay_rates WHERE employee=? AND start<=? AND (end='' OR end>=?) ORDER BY start DESC LIMIT 1").get(employee,date,date) as Omit<Amount,'allowances'|'total'>&{id:number}|undefined;
    if(!rate)return null;
    const allowances=this.raw.prepare('SELECT name,amount FROM allowances WHERE rate=? ORDER BY id').all(rate.id) as Amount['allowances'];
    return {...rate,allowances,total:allowances.reduce((sum,line)=>sum+line.amount,rate.basic)};
  }
  profile(employee:number):Profile{
    const history=(sql:string)=>this.raw.prepare(sql).all(employee) as DataRow[];
    const person=this.raw.prepare('SELECT firstName,middleNames,surname,preferredName,dob,nationality,identityType,identityNumber,phone,email,address FROM personnel WHERE employee=?').get(employee) as Profile['personal'];
    return {row:this.row(employee),personal:person,contact:(this.raw.prepare('SELECT name,relationship,phone,alternative FROM contacts WHERE employee=?').get(employee) as Profile['contact'])??null,
      contracts:history('SELECT id,type,start,expiry,probation FROM contracts WHERE employee=? ORDER BY start DESC'),
      assignments:history('SELECT a.id,a.department departmentId,a.position positionId,a.site siteId,a.manager managerId,a.effective,a.status,d.name department,p.name position,s.name site,m.full_name manager FROM assignments a LEFT JOIN org_units d ON d.id=a.department LEFT JOIN org_units p ON p.id=a.position LEFT JOIN org_units s ON s.id=a.site LEFT JOIN employees m ON m.id=a.manager WHERE a.employee=? ORDER BY a.effective DESC,a.id DESC'),
      corrections:history('SELECT kind,changes,reason,reconciliation,created FROM employment_revisions WHERE employee=? ORDER BY id DESC').map(r=>({...r,changes:(JSON.parse(String(r.changes)) as model.CorrectionReview['changes']).map(c=>c.field+': '+c.before+' → '+c.after).join('; ')})),
      events:history('SELECT effective,action,reason,created FROM events WHERE employee=? ORDER BY effective DESC,id DESC'),
      rates:history('SELECT start,end,basic,currency,reason FROM pay_rates WHERE employee=? ORDER BY start DESC'),
      documents:history('SELECT id,title,category,issued,expiry,created,ext,size,hash,version,archived FROM employee_files WHERE employee=? ORDER BY id DESC')};
  }
  search(input:z.output<typeof model.query>){
    const conditions=['archived=@archived'];const params:Record<string,string|number>={archived:+input.archived,today:this.today()};
    if(input.search){conditions.push('(instr(lower(fullName),lower(@search))>0 OR instr(lower(employeeNo),lower(@search))>0)');params.search=input.search;}
    for(const kind of model.kinds)if(input[kind]){conditions.push(kind+'Id=@'+kind);params[kind]=input[kind]!;}
    if(input.status){conditions.push('status=@status');params.status=input.status;}
    if(input.activity)conditions.push(input.activity==='active'?"status IN ('Active','Probation')":"status NOT IN ('Active','Probation')");
    if(input.due){const between=" BETWEEN @today AND date(@today,'+30 days')";
      conditions.push(input.due==='document'?'EXISTS(SELECT 1 FROM employee_files f WHERE f.employee=r.id AND f.archived=0 AND f.expiry'+between+')':(input.due==='contract'?'expiry':'probation')+between);}
    const source=' FROM ('+registerSQL+') r WHERE '+conditions.join(' AND ');
    const total=this.raw.prepare('SELECT count(*)'+source).pluck().get(params) as number;
    const rows=this.raw.prepare('SELECT *'+source+' ORDER BY '+input.sort+' COLLATE NOCASE '+(input.descending?'DESC':'ASC')+',id LIMIT @size OFFSET @offset').all({...params,size:input.size,offset:input.page*input.size}) as Row[];
    return {rows,total};
  }
  dashboard():model.Metrics{
    const count=(filter:model.Query)=>this.search(model.query.parse({...filter,size:10})).total;
    const total=count({}),active=count({status:'Active'})+count({status:'Probation'});
    const groups=this.raw.prepare(`WITH r AS (${registerSQL}) SELECT u.kind,u.id,u.name,count(*) count FROM r JOIN org_units u ON (u.kind='department' AND u.id=r.departmentId OR u.kind='site' AND u.id=r.siteId) WHERE archived=0 GROUP BY u.id ORDER BY u.kind,u.name`).all({today:this.today()}) as model.Metrics['groups'];
    return {total,active,inactive:total-active,groups,contract:count({due:'contract'}),probation:count({due:'probation'}),document:count({due:'document'})};
  }
}
