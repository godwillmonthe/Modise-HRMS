import * as m from '../shared/leave';
import {LeaveStore,stop} from './leave-store';
import {PersonnelError} from './personnel';
export function importLeave(db:LeaveStore,kind:'Opening'|'Holiday',calendar:number|null,rows:string[][],commit:boolean):m.Result{
 const header=kind==='Opening'?['employeeNo','leaveType','effective','days','source']:['date','observed','name'];
 if(rows.length<2||rows.length>1001||header.join('|')!==rows[0].map(cell=>cell.trim()).join('|'))stop('Expected headers: '+header.join(', '));
 if(kind==='Holiday'&&!calendar)stop('Select the target holiday calendar.');
 const errors:m.Row[]=[],sample:m.Row[]=[],seen=new Set<string>();
 db.raw.transaction(()=>{
  if(!commit)db.raw.exec('SAVEPOINT leave_import_preview');
  try{for(const [index,line] of rows.slice(1).entries()){
   try{
    if(line.length>header.length)stop('Unexpected extra columns.');
    if(kind==='Opening'){
     const [number,name,effective,amount,reason]=line;
     const employee=db.scalar('SELECT id FROM employees WHERE employee_no=? COLLATE NOCASE',number),type=db.scalar('SELECT id FROM leave_types WHERE name=? COLLATE NOCASE',name);
     if(!employee||!type)stop('Unknown employee number or leave type.');
     const value=m.posting.parse({employee,type,effective,units:m.decimalUnits(amount),kind,reason});
     db.post(value);if(sample.length<25)sample.push({row:index+2,employee:number,type:name,effective,days:amount});
    }else{
     const [date,observed,name]=line;if(seen.has(date)||db.scalar('SELECT count(*) FROM holidays WHERE calendar=? AND date=?',calendar,date))stop('Holiday already present; use manual correction.');
     seen.add(date);db.holiday(m.holiday.parse({calendar,date,observed,name}));if(sample.length<25)sample.push({row:index+2,date,observed,name});
    }
   }catch(error){if(commit)stop('Import changed or failed. Preview again.');errors.push({row:index+2,error:error instanceof PersonnelError?error.message:'Check column values and precision.'});}
  }
  if(commit)db.audit(kind==='Opening'?'opening.import':'holiday.import');
  }finally{if(!commit)db.raw.exec('ROLLBACK TO leave_import_preview; RELEASE leave_import_preview');}
 }).immediate();
 return {rows:errors.length?errors:sample,total:rows.length-1,message:errors.length?errors.length+' rows require correction.':(rows.length-1)+(commit?' rows imported.':' valid rows. Confirm to import.')};
}
