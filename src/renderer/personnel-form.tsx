import {ManagerPicker,UnitPicker} from './employment-selectors';
import {useConfirmation} from './ui/confirmation';
import React,{useEffect,useRef,useState} from 'react';
import {Button} from './ui/button';
import * as model from '../shared/personnel';
import type {z} from 'zod';

export type Field={employee?:number;key:string;label:string;section?:string;type?:string;required?:boolean;options?:readonly (string|{label:string;value:string})[];initial?:string|number|null;hint?:string};
export type Values=Record<string,string>;
export function message(error:unknown){
  if(error && typeof error==='object' && 'issues' in error){
    return (error as z.ZodError).issues.map(issue=>(issue.path.join('.')||'Form')+' — '+issue.message).join('; ');
  }
  return error instanceof Error?error.message.replace(/^.*Error invoking remote method.*?Error: /,''):'Operation failed.';
}
export function Fields({fields,save,label,confirm,onCancel}:{fields:Field[];save:(value:Values)=>Promise<unknown>;label:string;confirm?:string;onCancel?:()=>void}){
  const {ask,modal}=useConfirmation();
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),dirty=useRef(false),form=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    const leave=(event:MouseEvent)=>{const element=event.target as HTMLElement;
      if(dirty.current&&!form.current?.contains(element)&&element.closest('button,a')&&!window.confirm('Discard unsaved changes?')){event.preventDefault();event.stopPropagation();}
      else if(element.closest('button,a')&&!form.current?.contains(element))dirty.current=false;};
    document.addEventListener('click',leave,true);
    return ()=>document.removeEventListener('click',leave,true);
  },[]);
  return <form ref={form} onChange={()=>{dirty.current=true;}} onSubmit={async event=>{
    event.preventDefault();const element=event.currentTarget;if(busy)return;
    if(confirm&&!await ask(confirm)){onCancel?.();return;}
    setBusy(true);setError('');try{await save(Object.fromEntries(new FormData(element)) as Values);element.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach(input=>{input.value="";});dirty.current=false;}catch(err){setError(message(err));}finally{setBusy(false);}
  }}>{modal}{fields.map((field,index)=><React.Fragment key={field.key}>{field.section&&fields[index-1]?.section!==field.section&&<h3 className="field-group">{field.section}</h3>}
    {field.type==='manager'?<ManagerPicker field={field}/>:field.type==='unit'?<UnitPicker field={field}/>:<label><span>{field.label}{field.required&&<span className="required" aria-hidden="true"> *</span>}</span>{field.options?<select name={field.key} required={field.required} defaultValue={field.initial??''}>{field.options.map(option=>typeof option==='string'?<option key={option}>{option}</option>:<option key={option.value} value={option.value}>{option.label}</option>)}</select>:
    field.type==='textarea'?<textarea name={field.key} defaultValue={field.initial??''}/>:<input type={field.type??'text'} name={field.key} defaultValue={field.initial??''} required={field.required} maxLength={500}/>}
    {field.hint&&<small>{field.hint}</small>}</label>}</React.Fragment>)}<div className="form-actions">{error&&<p role="alert">{error}</p>}<Button disabled={busy}>{busy?'Working…':label}</Button></div></form>;
}
export const personalFields:Field[]=[{key:'firstName',label:'First name',required:true},{key:'middleNames',label:'Middle names'},{key:'surname',label:'Surname',required:true},
  {key:'preferredName',label:'Preferred name'},{key:'dob',label:'Date of birth',type:'date'},{key:'nationality',label:'Nationality'},
  {key:'identityType',label:'Identification type',options:model.identityTypes},{key:'identityNumber',label:'Identification number'},
  {key:'phone',label:'Contact number'},{key:'email',label:'Email',type:'email'},{key:'address',label:'Residential address'}].map(field=>({...field,section:'Personal information'}));
export const contactFields:Field[]=[{key:'name',label:'Contact full name'},{key:'relationship',label:'Relationship'},{key:'contactPhone',label:'Primary contact number'},{key:'alternative',label:'Alternative number'}].map(field=>({...field,section:'Emergency contact'}));
export const payFields:Field[]=[{key:'basic',label:'Basic salary',hint:'Enter major currency units, for example 1250.50.'},{key:'allowances',label:'Fixed allowances',type:'textarea',hint:'One allowance per line, for example Transport: 50.00'},
  {key:'currency',label:'Currency',initial:'BWP'},{key:'start',label:'Compensation effective date',type:'date'},{key:'end',label:'Compensation end date',type:'date'},{key:'payReason',label:'Adjustment reason'}].map(field=>({...field,section:'Compensation'}));
export const contractFields:Field[]=[{key:'contractType',label:'Contract type'},{key:'contractStart',label:'Contract start',type:'date'},{key:'expiry',label:'Contract expiry',type:'date'},{key:'probation',label:'Probation end',type:'date'}].map(field=>({...field,section:'Contract'}));
export function orgFields(units:model.Unit[],row?:model.Row):Field[]{return [...model.kinds.map(kind=>{
  const current=row?.[kind==='department'?'departmentId':kind==='position'?'positionId':'siteId'];
  return {key:kind,type:'unit',label:kind[0].toUpperCase()+kind.slice(1),initial:current,section:'Employment',options:[{value:'',label:'Unassigned'},...units.filter(unit=>unit.kind===kind&&(unit.active||unit.id===current)).map(unit=>({value:String(unit.id),label:unit.name}))]};
}),{key:'manager',label:'Reporting manager',initial:row?.manager,hint:row?.managerName,employee:row?.id,type:'manager',section:'Employment'}];}
export function person(data:Values){return model.personal.parse(Object.fromEntries(personalFields.map(field=>[field.key,data[field.key]])));}
export function assignment(data:Values){return model.assignment.parse(Object.fromEntries([...model.kinds,'manager'].map(key=>[key,data[key]?Number(data[key]):null])));}
export function emergency(data:Values){return model.contact.parse({name:data.name,relationship:data.relationship,phone:data.contactPhone,alternative:data.alternative});}
export function agreement(data:Values){return model.contract.parse({type:data.contractType,start:data.contractStart,expiry:data.expiry,probation:data.probation});}
function minor(value:string){if(!/^\d{1,10}(\.\d{1,2})?$/.test(value.trim()))throw new Error('Enter a non-negative amount with up to two decimals.');
  const [whole,fraction='']=value.trim().split('.');return Number(whole)*100+Number(fraction.padEnd(2,'0'));}
export function remuneration(data:Values){return model.pay.parse({basic:minor(data.basic),start:data.start,end:data.end,currency:data.currency,reason:data.payReason||'Initial remuneration',
  allowances:data.allowances.split(/\r?\n/).filter(line=>line.trim()).map(line=>{const parts=line.split(':');if(parts.length!==2)throw new Error('Use Name: amount for each allowance.');return {name:parts[0].trim(),amount:minor(parts[1])};})});}
export function has(data:Values,fields:Field[],ignore:string[]=[]){return fields.some(field=>!ignore.includes(field.key)&&Boolean(data[field.key]));}
export function Registration({units,currency,done}:{units:model.Unit[];currency:string;done:(id:number)=>void}){
  const fields:Field[]=[...personalFields,{key:'employeeNo',label:'Employee number',hint:'Leave blank for the next configured number.',section:'Employment'},
    {key:'commencement',label:'Employment commencement',type:'date',required:true,section:'Employment'},
    {key:'assignmentDate',label:'Initial assignment effective date',type:'date',section:'Employment'},...orgFields(units),{key:'status',label:'Status',options:['Active','Probation'],section:'Employment'},
    ...contractFields,...payFields.map(field=>field.key==='currency'?{...field,initial:currency}:field),...contactFields];
  return <Fields fields={fields} label="Save employee" save={async data=>{const input=model.registration.parse({employeeNo:data.employeeNo,personal:person(data),assignment:assignment(data),commencement:data.commencement,assignmentDate:data.assignmentDate,status:data.status,
    contract:has(data,contractFields)?agreement(data):undefined,pay:has(data,payFields,['currency'])?remuneration(data):undefined,contact:has(data,contactFields)?emergency(data):undefined});
    done(await window.hr.personnel.register(input));}}/>;
}
