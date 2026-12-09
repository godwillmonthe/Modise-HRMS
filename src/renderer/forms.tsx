import {useConfirmation} from './ui/confirmation';
import React,{useState} from 'react';
import {Button} from './ui/button';

type Field={key:string;label:string;type?:string;value?:string|number;options?:string[];auto?:string;min?:number;max?:number;optional?:boolean};
export function Form({fields,submit,onSave,confirm}:{fields:Field[];submit:string;onSave:(data:Record<string,string>)=>Promise<void>;confirm?:string}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const {ask,modal}=useConfirmation();
  return <form onSubmit={async event=>{
    event.preventDefault();const form=event.currentTarget;if(busy || (confirm&&!await ask(confirm)))return;
    const values=Object.fromEntries(new FormData(form)) as Record<string,string>;
    if(values.confirmation!==undefined && values.password!==values.confirmation){setError('Passwords must match.');return;}
    setBusy(true);setError('');
    try{await onSave(values);form.reset();}catch{setError(submit.includes('restore')?'Restore failed. Check the backup, passphrase and current password before trying again.':submit.includes('backup')?'Backup failed. Check the passphrase, destination and available space.':'Request unsuccessful. Check the values and try again.');}
    finally{setBusy(false);}
  }}>
    {modal}{fields.map(field=><label key={field.key}><span>{field.label}{!field.optional&&<span className="required" aria-hidden="true"> *</span>}</span>{field.options?
      <select name={field.key} defaultValue={field.value}>{field.options.map(option=><option key={option}>{option}</option>)}</select>:
      <input name={field.key} type={field.type??'text'} required={!field.optional} defaultValue={field.value} autoComplete={field.auto}
        minLength={field.type==='password'&&field.auto==='new-password'?12:undefined} maxLength={1024} min={field.min} max={field.max}/>}</label>)}
    <div className="form-actions">{error&&<p role="alert">{error}</p>}<Button disabled={busy}>{busy?'Working…':submit}</Button></div>
  </form>;
}
export const username={key:'username',label:'Username',auto:'username'};
export const current={key:'current',label:'Current password',type:'password',auto:'current-password'};
export const passwords=[{key:'password',label:'New password (12 characters minimum)',type:'password',auto:'new-password'},
  {key:'confirmation',label:'Confirm new password',type:'password',auto:'new-password'}];
