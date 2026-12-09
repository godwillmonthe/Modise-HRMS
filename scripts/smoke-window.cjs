const { app, dialog } = require('electron');
const { resolve,join } = require('node:path');
const { readFileSync,readdirSync,mkdirSync,writeFileSync } = require('node:fs');
const assert = require('node:assert/strict');
app.setPath('userData', process.argv[2]);
app.setAppPath(resolve('.'));
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const profile=process.argv[2], destination=profile+'-exports';
mkdirSync(destination,{recursive:true});
dialog.showOpenDialog=async (_parent,options)=>({canceled:false,filePaths:[options.properties.includes('openDirectory')?
  destination:options.filters[0].extensions.includes('pdf')?join(profile,'fictional.pdf'):options.filters[0].extensions.includes('xlsx')?
  join(profile,'employees.csv'):join(destination,readdirSync(destination).find(name=>name.endsWith('.brj')))]});
dialog.showSaveDialog=async (_parent,options)=>({canceled:false,filePath:join(destination,options.defaultPath)});
const fail = error => { console.error(error instanceof Error ? error.message : 'Electron smoke check failed'); app.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
app.on('browser-window-created', (_event, window) => {
  window.setSize(1366,768);
  const contents = window.webContents;
  contents.debugger.attach('1.3');
  contents.debugger.on('message', (_event, method, params) => {
    if (method === 'Runtime.exceptionThrown') fail(new Error('Unhandled renderer exception'));
    const url = method === 'Network.requestWillBeSent' ? params.request.url :
      method === 'Network.webSocketCreated' ? params.url : '';
    if (/^(https?|wss?):/i.test(url)) fail(new Error('Unexpected renderer network request'));
  });
  void contents.debugger.sendCommand('Network.enable');
  void contents.debugger.sendCommand('Runtime.enable');
  contents.on('render-process-gone', fail);
  contents.on('console-message', event => {
    if (event.level === 'error') fail(new Error(event.message));
  });
  contents.once('did-finish-load', async () => {
    const evaluate = expression => contents.executeJavaScript(expression);
    async function until(expression) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate(expression)) return;
        await new Promise(done => setTimeout(done, 75));
      }
      throw new Error('Timed out waiting for ' + expression);
    }
    await until("document.querySelector('header img')?.naturalWidth > 0");
    const original = readFileSync(resolve('resources/branding/letterhead.svg'));
    assert.equal(await evaluate("document.querySelector('header img').src === " +
      JSON.stringify('data:image/svg+xml;base64,' + original.toString('base64'))), true);
    const heading=text=>until("document.querySelector('h1')?.textContent === "+JSON.stringify(text));
    async function fill(values){
      await evaluate(`Object.entries(${JSON.stringify(values)}).forEach(([name,value])=>{
        document.querySelector('[name="'+name+'"]').value=value;
      });document.querySelector('form').requestSubmit();`);
    }
    const login={username:'fictional.admin',password:'Fictional passphrase for smoke'};
    const loginForm=async()=>{await heading('Sign in');await fill(login);await heading('Dashboard');};
    assert.equal(await evaluate("window.hr.personnel.search({}).then(()=>false,()=>true)"),true);
    if(process.argv[3]==='create'){
      await heading('Set up administrator');await fill({...login,name:'Example Administrator',confirmation:login.password});
      await heading('Save your recovery codes');await until("document.querySelectorAll('code').length===8");
      await evaluate("document.querySelector('[type=checkbox]').click()");
      await evaluate("document.querySelector('section button').click()");
    }
    await loginForm();
    await until("document.querySelector('.metric') !== null");
    mkdirSync(resolve('out','screenshots'),{recursive:true});
    async function capture(name){
      contents.setBackgroundThrottling(false);
      await evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))");
      await new Promise(done=>setTimeout(done,350));
      try{
        const image=await contents.capturePage();
        if(image.isEmpty())throw new Error('Empty capture');
        writeFileSync(resolve('out','screenshots',name+'.png'),image.toPNG());
      }catch{
        try{const shot=await contents.debugger.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:false});
          writeFileSync(resolve('out','screenshots',name+'.png'),Buffer.from(shot.data,'base64'));
        }catch{console.warn('Display surface unavailable for '+name);}
      }
    }
    await capture('phase1-dashboard');
    for (const page of ['Leave Management','Documents','Reports','Audit Logs','Backup & Restore','Settings','Dashboard','Employees']) {
      const title = JSON.stringify(page);
      await evaluate("Array.from(document.querySelectorAll('aside button')).find(button => button.textContent === " + title + ").click()");
      await until("document.querySelector('h1').textContent === " + title);
    }
    async function click(text){await evaluate("Array.from(document.querySelectorAll('button')).find(el=>el.textContent==="+JSON.stringify(text)+").click()");}
    async function personnel(method,input){return evaluate('window.hr.personnel.'+method+'('+JSON.stringify(input)+')');}
    await until("document.querySelector('input[type=search]') !== null");
    if(process.argv[3]==='create'){
      for(const [kind,name] of [['department','Synthetic Operations'],['site','Demo North'],['site','Demo South'],['position','Test specialist']])await personnel('saveMaster',{kind,name});
      await click('Register');
      await click('New employee');
      const {units}=await personnel('masters',null);
      await until("document.querySelector('select[name=department]').options.length>1");
      await fill({employeeNo:'PHASE0-TEST',firstName:'Fictional',surname:'Example',commencement:'2025-01-01',department:units.find(unit=>unit.kind==='department').id,
        position:units.find(unit=>unit.kind==='position').id,site:units.find(unit=>unit.name==='Demo North').id,contractType:'Fixed term',contractStart:'2025-01-01',expiry:'2025-06-30'});
      await until("document.querySelector('.identity h2')?.textContent==='Fictional Example'");
      await click('Personal information');await click('Edit section');
      await fill({preferredName:'Demo'});await until("!document.querySelector('input[name=preferredName]')");
      const {rows}=await personnel('search',{search:'PHASE0'}),employee=rows[0].id;
      await personnel('lifecycle',{employee,action:'Work-site transfer',effective:'2025-06-01',reason:'Synthetic move',assignment:{department:rows[0].departmentId,position:rows[0].positionId,site:units.find(unit=>unit.name==='Demo South').id}});
      await personnel('lifecycle',{employee,action:'Contract renewal',effective:'2025-07-01',reason:'Synthetic renewal',contract:{type:'Fixed term',start:'2025-07-01',expiry:'2027-07-01'}});
      await personnel('compensation',{employee,value:{basic:250000,currency:'BWP',start:'2025-07-01',reason:'Synthetic rate',allowances:[{name:'Transport',amount:5000}]}});
      writeFileSync(join(profile,'fictional.pdf'),'%PDF-1.4\nFictional test fixture\n%%EOF');
      await personnel('attach',{employee,title:'Fictional agreement',category:'Employment contract'});
    }
    await click('Register');await until("document.querySelector('tbody')?.textContent.includes('PHASE0-TESTFictional Example')");
    await evaluate(`const input=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'PHASE0');input.dispatchEvent(new Event('input',{bubbles:true}));`);
    const {rows}=await personnel('search',{search:'PHASE0',status:'Active'});assert.equal(rows.length,1);
    await capture('phase2-register');await click('Fictional Example');await until("document.querySelector('.identity h2')?.textContent==='Fictional Example'");
    await capture('phase2-profile');
    const record=await personnel('profile',rows[0].id);
    assert.equal(record.personal.preferredName,'Demo');assert.equal(record.row.site,'Demo South');assert.equal(record.contracts.length,2);
    assert.equal(record.documents.length,1);assert.equal(record.events.length,3);
    if(process.argv[3]==='create'){
      await evaluate("window.hr.lock()");await heading('Workspace locked');
      assert.equal(await evaluate("window.hr.personnel.search({}).then(()=>false,()=>true)"),true);
      assert.equal(await evaluate("document.querySelector('.identity')===null && !document.body.textContent.includes('Fictional Example')"),true);
      await fill({password:login.password});await heading('Dashboard');
    }else{
      const passphrase='Fictional backup secret';
      assert.equal(await evaluate('window.hr.backup('+JSON.stringify({passphrase,scheduled:true})+')'),true);
      const sealed=readFileSync(join(profile,'scheduled-backup.dpapi'));
      assert.equal(sealed.includes(Buffer.from(passphrase)),false);
      const nativeDb=require('better-sqlite3');
      const testDb=new nativeDb(join(profile,'database','baroju.db'));
      try{testDb.prepare("UPDATE backups SET created=?").run('2000-01-01T00:00:00.000Z');}finally{testDb.close();}
      const deadline=Date.now()+75000;
      while(readdirSync(destination).length<2 && Date.now()<deadline)await new Promise(done=>setTimeout(done,500));
      assert.equal(readdirSync(destination).length,2,'Expected an overdue scheduled backup');
      await personnel('register',{employeeNo:'AFTER',personal:{firstName:'Fictional',surname:'Later'},assignment:{},commencement:'2025-01-01'});
      assert.equal(await evaluate('window.hr.restore('+JSON.stringify({passphrase,current:login.password})+')'),true);
      await loginForm();
      const numbers=await evaluate("window.hr.personnel.search({}).then(result=>result.rows.map(row=>row.employeeNo))");
      assert.deepEqual(numbers,['PHASE0-TEST']);
      const restored=await personnel('profile',rows[0].id);assert.equal(restored.documents[0].hash,record.documents[0].hash);
      assert.equal((await personnel('asOf',{employee:rows[0].id,date:'2025-08-01'})).total,255000);
      assert.equal(await personnel('exportDocument',{id:restored.documents[0].id}),true);
      assert.deepEqual(readFileSync(join(destination,'employee-document.pdf')),readFileSync(join(profile,'fictional.pdf')));
      assert.equal(await personnel('template',null),true);
      writeFileSync(join(profile,'employees.csv'),'employeeNo,firstName,surname,commencement\nSMOKE-IMPORT,Synthetic,Import,2025-01-01');
      const sheet=await personnel('openSheet',null);
      const preview=await personnel('preview',{token:sheet.token,mapping:{employeeNo:0,firstName:1,surname:2,commencement:3}});
      assert.deepEqual(preview.errors,[]);assert.equal(await personnel('commit',sheet.token),1);
      assert.equal(await personnel('exportSheet',{query:{search:'SMOKE-IMPORT'},columns:['employeeNo','fullName'],sensitive:false,confirmed:true}),1);
      const {readSheet}=require('read-excel-file/node');
      assert.deepEqual(await readSheet(join(destination,'employee-register.xlsx')),[['employeeNo','fullName'],['SMOKE-IMPORT','Synthetic Import']]);
    }
    assert.equal(await evaluate("performance.getEntriesByType('resource').some(entry => /^https?:/.test(entry.name))"), false);
    app.quit();
  });
});
require('../out/main/index.js');
