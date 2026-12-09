// Invoked only by the opt-in Electron smoke runner, after its restore assertions.
const assert=require('node:assert/strict');
const {writeFileSync,mkdirSync}=require('node:fs');
const {resolve}=require('node:path');

module.exports=async function review({window,contents,evaluate,until,click,personnel,leave,fill,employee}){
 const {units}=await personnel('masters',null);
 const departments=[units.find(row=>row.kind==='department').id];
 for(const name of ['Demonstration Catering','Demonstration Stores']){
  await personnel('saveMaster',{kind:'department',name});
  departments.push((await personnel('masters',null)).units.find(row=>row.name===name).id);
 }
 const names=['Ada','Bela','Caro','Dara','Eli','Fara','Gita','Hana','Ira','Juno','Kira','Lina','Mira','Nora','Ola','Pia'];
 const sites=units.filter(row=>row.kind==='site');
 const today=new Date().toISOString().slice(0,10),day=1000000;
 const shift=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 const type=1, {id:version}=await leave('policy',{type,name:'Illustrative schedule',start:shift(-60),confirmed:true,rules:{method:'Manual',annual:0,cycle:'Calendar year',timing:'Period end',prorate:false,rounding:'Nearest',increment:1,carryLimit:null,expiryDays:null,cap:null,statuses:['Active','Probation'],contract:'',excludeUnpaid:false,holidays:'Count rostered holidays'}});
 const {id:schedule}=await leave('schedule',{name:'Review roster',anchor:today,pattern:'1'});
 for(const [i,firstName] of names.entries()){
  const id=await personnel('register',{employeeNo:'DEMO-'+String(i+1).padStart(3,'0'),personal:{firstName,surname:'Example'},commencement:shift(-90),status:i%5===0?'Probation':'Active',assignment:{department:departments[i%3],site:sites[i%sites.length].id,position:units.find(row=>row.kind==='position').id}});
  if(i>=6)continue;
  await leave('assign',{version,employee:id,start:shift(-60)});await leave('roster',{schedule,employee:id,start:shift(-60)});
  await leave('post',{employee:id,type,effective:shift(-45),kind:'Opening',units:12500000,reason:'Fictional review fixture'});
  const {id:request}=await leave('create',{input:{employee:id,type,start:shift(i),end:shift(i+1),requested:today,part:'Full'},status:i===5?'Draft':'Pending'});
  if(i<3)await leave('decision',{request,action:'Approve',preview:(await leave('detail',request)).token,officer:'Review supervisor',reason:''});
  if(i===4)await leave('decision',{request,action:'Reject',officer:'',reason:'Synthetic review decision'});
 }
 const dir=resolve('out','screenshots');mkdirSync(dir,{recursive:true});
 async function size(width,height,scale=1){
  await contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false});
  await until('window.innerWidth==='+width+' && window.innerHeight==='+height);
 }
 async function shot(name){
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const {data}=await contents.debugger.sendCommand('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});
  writeFileSync(resolve(dir,'ui-'+name+'.png'),Buffer.from(data,'base64'));
  const buffer=Buffer.from(data,'base64');const viewport=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
  assert.ok(Math.abs(buffer.readUInt32BE(16)-viewport[0]*viewport[2])<=1,name+' screenshot width');
  assert.ok(Math.abs(buffer.readUInt32BE(20)-viewport[1]*viewport[2])<=1,name+' screenshot height');
  assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.documentElement.scrollHeight<=window.innerHeight'),true,name+' window overflow');
 }

 async function nav(name){await evaluate("Array.from(document.querySelectorAll('aside button')).find(el=>el.getAttribute('aria-label')==="+JSON.stringify(name)+").click()");await until("document.querySelector('h1').textContent==="+JSON.stringify(name));}
 for(const [width,height] of [[1366,768],[1920,1080]]){
  await size(width,height);await nav('Employees');await nav('Dashboard');await until("document.querySelector('.distribution meter')");await shot('dashboard-'+width);
  await nav('Employees');await until("document.querySelectorAll('.register-table tbody tr').length>=12");await shot('register-'+width);
  await nav('Leave Management');await click('Calendar');await until("document.querySelector('.leave-month button')");await shot('calendar-'+width);
 }
 await size(1366,768);await nav('Employees');await click('Add employee');await shot('registration');
 await click('Register');await until("document.querySelector('.register-table tbody')?.textContent.includes('Fictional Example')");await click('Fictional Example');await until("document.querySelector('.identity')");await shot('profile');await click('Compensation');await shot('compensation');
 await nav('Leave Management');await until("document.querySelector('.cards')");await shot('leave-dashboard');
 await click('Register');await until("document.querySelector('.leave-grid tbody tr')");await shot('leave-register');
 await click('New request');await shot('request');await click('Balances');await fill({employee,type,date:'2025-02-28'});await until("document.querySelector('.balance-amount')");await shot('balance');
 await click('Configuration');await click('Policy versions');await shot('policy');
 await nav('Settings');await shot('settings');await fill({...await evaluate('window.hr.settings()'),appearance:'dark'});await until("document.querySelector('.shell[data-theme=dark]')");
 await nav('Backup & Restore');await shot('backup-dark');
 await evaluate("const restoreForm=document.querySelectorAll('form')[1];restoreForm.querySelectorAll('input').forEach(i=>i.value='Fictional review secret');restoreForm.querySelector('button').focus();restoreForm.requestSubmit()");
 await until("document.querySelector('dialog[open]')?.contains(document.activeElement)");
 contents.sendInputEvent({type:'keyDown',keyCode:'Escape'});contents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
 await until("!document.querySelector('dialog[open]') && document.activeElement?.textContent==='Choose backup to restore'");
 await nav('Audit Logs');await until("document.querySelector('tbody tr')");await shot('audit-dark');
 await nav('Dashboard');await until("document.querySelector('.metric-card')");await shot('dashboard-dark');
 await evaluate("document.querySelector('[aria-label=\"Collapse sidebar\"]').click()");await until("document.querySelector('.shell[data-collapsed=true]')");await size(1093,614,1.25);
 await nav('Employees');await until("document.querySelector('.register-table tbody tr')");await shot('register-dark-scaled');
 window.focus();contents.focus();await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
 await evaluate("document.querySelector('[aria-label=\"Expand sidebar\"]').focus()");await until("document.activeElement?.getAttribute('aria-label')==='Expand sidebar'");
 for(const type of ['rawKeyDown','keyUp'])await contents.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});await until("document.querySelector('.shell[data-collapsed=false]')");
 await contents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');window.focus();
};
