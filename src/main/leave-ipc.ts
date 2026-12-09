import {dialog,ipcMain,type BrowserWindow,type IpcMainInvokeEvent} from 'electron';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import * as m from '../shared/leave';
import {LeaveStore,stop} from './leave-store';
import {LeaveRequests} from './leave-requests';
import {LeaveAccrual} from './leave-accrual';
import {LeaveReports} from './leave-reports';
import {importLeave} from './leave-import';
import {Personnel,PersonnelError} from './personnel';
import {readRows,workbook} from './sheets';
import {writeSelected} from './personnel-files';
export function leaveIPC(personnel:Personnel,window:()=>BrowserWindow,authorize:(event:IpcMainInvokeEvent)=>void,busy:()=>boolean,roots:string[]){
 const db=new LeaveStore(personnel),requests=new LeaveRequests(db),accrual=new LeaveAccrual(db),reports=new LeaveReports(db),auth=personnel.auth;
 let pending:{token:string;epoch:number;kind:'Opening'|'Holiday';calendar:number|null;rows:string[][]}|undefined,lastDay='';
 function guard(epoch:number){auth.same(epoch);if(busy())stop('Backup operation in progress.');}
 function bind<K extends keyof typeof m.operations>(key:K,work:(value:z.output<(typeof m.operations)[K]>)=>Promise<m.Result>|m.Result|void){
  ipcMain.handle('leave:'+key,async(event,...args)=>{
   authorize(event);guard(auth.active());const parsed=z.tuple([m.operations[key]]).safeParse(args);
   if(!parsed.success)throw new Error('Check the leave form fields.');
   try{return await work(parsed.data[0] as z.output<(typeof m.operations)[K]>)??{rows:[]};}
   catch(error){throw new Error(error instanceof PersonnelError?error.message:'Leave operation failed. Check configuration and values.');}
  });
 }
 const write=<T>(work:()=>T)=>db.raw.transaction(work).immediate();
 bind('confirmPolicy',id=>write(()=>{db.version(id);db.run('UPDATE leave_versions SET confirmed=1 WHERE id=?',id);db.audit('policy.confirm',id);}));
 bind('endPolicy',({id,end})=>write(()=>{const version=db.version(id);if(end<version.start||(version.end&&end>version.end)||db.scalar("SELECT count(*) FROM leave_assignments WHERE version=? AND (end='' OR end>?)",id,end))stop('End affected assignments first.');db.run('UPDATE leave_versions SET end=? WHERE id=?',end,id);db.audit('policy.end',id);}));
 bind('endRoster',({id,end})=>write(()=>{if(!db.run("UPDATE rosters SET end=? WHERE id=? AND start<=? AND (end='' OR end>=?)",end,id,end,end).changes)stop('Invalid roster end date.');db.audit('roster.end',id);}));
 bind('config',()=>db.config());bind('saveType',value=>write(()=>db.saveType(value)));bind('policy',value=>write(()=>db.policy(value)));
 bind('previewAssignment',value=>db.assign(value,false));bind('assign',value=>write(()=>db.assign(value,true)));
 bind('endAssignment',value=>write(()=>db.endAssignment(value.id,value.end)));
 bind('schedule',value=>write(()=>db.schedule(value)));bind('roster',value=>write(()=>db.roster(value)));bind('exception',value=>write(()=>db.exception(value)));
 bind('calendar',value=>write(()=>db.calendar(value)));bind('holiday',value=>write(()=>db.holiday(value)));
 bind('previewRequest',value=>requests.preview(value));bind('create',value=>write(()=>requests.create(value.input,value.status)));bind('decision',value=>write(()=>requests.decide(value)));
 bind('detail',id=>requests.detail(id));bind('balance',value=>({rows:[db.balance(value.employee,value.type,value.date)]}));bind('post',value=>write(()=>db.post(value)));
 bind('process',value=>accrual.process(value.through,value.preview));bind('profile',id=>reports.profile(id));bind('metrics',()=>reports.metrics());
 bind('register',q=>reports.report('Requests',q));bind('calendarView',q=>reports.calendar(q));bind('report',value=>reports.report(value.kind,value.filter));
 bind('previewImport',async value=>{
  const epoch=auth.active();pending=undefined;
  const result=await dialog.showOpenDialog(window(),{properties:['openFile'],filters:[{name:'Leave import',extensions:['xlsx','csv']}]});
  guard(epoch);if(result.canceled)return {rows:[]};const rows=await readRows(result.filePaths[0]);guard(epoch);
  const preview=importLeave(db,value.kind,value.calendar,rows,false);
  if(!preview.rows.some(row=>'error' in row)){pending={token:randomUUID(),epoch,...value,rows};preview.token=pending.token;}return preview;
 });
 bind('commitImport',token=>{if(!pending||pending.token!==token) return stop('Preview expired.');
   guard(pending.epoch);const result=importLeave(db,pending.kind,pending.calendar,pending.rows,true);pending=undefined;return result;});
 bind('cancelImport',token=>{if(pending?.token===token)pending=undefined;});
 bind('export',async value=>{
  const epoch=auth.active();const choice=await dialog.showSaveDialog(window(),{defaultPath:'leave-'+value.kind.toLowerCase()+'.xlsx',filters:[{name:'Excel',extensions:['xlsx']}]});guard(epoch);
  if(choice.canceled||!choice.filePath)return {rows:[]};
  const result=reports.report(value.kind,value.filter,10001,0);if(!result.rows.length||result.rows.length>10000)stop('Select 1–10,000 report rows.');
  const keys=Object.keys(result.rows[0]);const days=new Set(['units','posted','futureCommitments','pending','projected']);const data=await workbook([keys.map(key=>days.has(key)?key+' (days)':key),...result.rows.map(row=>keys.map(key=>days.has(key)?m.days(Number(row[key])):String(row[key]??'')))]);
  guard(epoch);writeSelected(choice.filePath,data,'.xlsx',roots);db.audit('report.export');return {rows:[],message:result.rows.length+' rows exported.'};
 });
 const tick=()=>{if(auth.state()!=='active'||busy())return;const today=db.today();if(today===lastDay)return;
  try{accrual.process(today,false);lastDay=today;}catch{auth.log('leave.accrual.error','leave','failure',null,1);}};
 return {tick,changed:()=>{pending=undefined;lastDay='';queueMicrotask(tick);}};
}
