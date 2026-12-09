import React,{useEffect,useId,useRef,useState} from 'react';

export function useConfirmation(){
 const dialog=useRef<HTMLDialogElement>(null),pending=useRef<((value:boolean)=>void)|undefined>(undefined),trigger=useRef<HTMLElement|null>(null);
 const [question,setQuestion]=useState(''),heading=useId();
 useEffect(()=>{if(question)dialog.current?.showModal();},[question]);
 useEffect(()=>()=>{pending.current?.(false);},[]);
 function ask(text:string){
  if(pending.current)return Promise.resolve(false);
  trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  return new Promise<boolean>(resolve=>{pending.current=resolve;setQuestion(text);});
 }
 function finish(value:boolean){
  dialog.current?.close();pending.current?.(value);pending.current=undefined;setQuestion('');trigger.current?.focus();
 }
 const modal=question&&<dialog ref={dialog} className="confirm-dialog" aria-labelledby={heading} onCancel={event=>{event.preventDefault();finish(false);}}>
  <h2 id={heading}>Confirm action</h2><p>{question}</p><div className="actions"><button type="button" autoFocus className="secondary-action" onClick={()=>finish(false)}>Cancel</button><button type="button" className="primary-action" onClick={()=>finish(true)}>Confirm</button></div>
 </dialog>;
 return {ask,modal};
}
