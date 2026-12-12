import {Brand} from './ui/desktop';
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {Bridge} from '../shared/schema';
import type {State} from '../shared/foundation';
import {Workspace} from './workspace';
import {Form,username,passwords} from './forms';
import {Button} from './ui/button';
import './style.css';
import './desktop.css';
import './documents.css';
declare global {interface Window {hr:Bridge}}
function App(){
  const [state,setState]=useState<State>(),[codes,setCodes]=useState<string[]>([]),[recover,setRecover]=useState(false),[saved,setSaved]=useState(false),[failure,setFailure]=useState('');
  useEffect(()=>{
    let live=true;
    const update=()=>window.hr.state().then(next=>{if(!live)return;setState(next);setRecover(false);if(next!=='codes'){setCodes([]);setSaved(false);}}).catch(()=>setFailure('Unable to open workspace.'));
    const unsubscribe=window.hr.onState(()=>void update());
    void update();
    return ()=>{live=false;unsubscribe();};
  },[]);
  const [appearance,setAppearance]=useState<'light'|'dark'>(()=>window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  if(state==='active')return <Workspace onAppearance={setAppearance}/>;
  const heading=recover?'Recover account':state==='setup'?'Set up administrator':state==='codes'?'Save your recovery codes':state==='locked'?'Workspace locked':'Sign in';
  return <main className="gateway" data-theme={appearance}><header><Brand/></header><section key={heading}><h1>{heading}</h1>{failure&&<p role="alert">{failure}</p>}
    {!state?<p>Opening workspace…</p>:recover?<Form fields={[username,{key:'code',label:'One-time recovery code'},...passwords]} submit="Reset password" onSave={async data=>{await window.hr.recover({username:data.username,code:data.code,password:data.password,confirmation:data.confirmation});setRecover(false);}}/>:
    state==='setup'?<Form fields={[{key:'name',label:'Administrator full name'},username,...passwords]} submit="Create administrator" onSave={async data=>setCodes(await window.hr.setup({name:data.name,username:data.username,password:data.password,confirmation:data.confirmation}))}/>:
    state==='codes'?<><p>Store these single-use codes offline. Each code can reset the administrator password.</p><ul className="codes">{codes.map(code=><li key={code}><code>{code}</code></li>)}</ul><label><input type="checkbox" checked={saved} onChange={event=>setSaved(event.target.checked)}/> I have stored these codes securely.</label><Button disabled={!saved||!codes.length} onClick={()=>void window.hr.acknowledge()}>Continue to sign in</Button></>:
    <Form fields={[...(state==='locked'?[]:[username]),{key:'password',label:'Password',type:'password',auto:'current-password'}]} submit={state==='locked'?'Unlock':'Sign in'} onSave={async data=>{
      if(state==='locked')await window.hr.unlock(data.password);else{const pending=await window.hr.login({username:data.username,password:data.password});if(pending)setCodes(pending);}
    }}/>}
    {(state==='login'||state==='locked')&&<button className="text-button" onClick={()=>setRecover(!recover)}>{recover?'Return to sign in':'Use a recovery code'}</button>}
  </section></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
