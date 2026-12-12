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
  destination:options.filters[0].name==='PNG stamp'?resolve('tests/fixtures/fictional-stamp.png'):options.filters[0].extensions.includes('pdf')?join(profile,'fictional.pdf'):options.filters[0].extensions.includes('xlsx')?
  join(profile,'employees.csv'):join(destination,readdirSync(destination).find(name=>name.endsWith('.brj')))]});
dialog.showSaveDialog=async (_parent,options)=>({canceled:false,filePath:join(/^(BRJ-|DRAFT-)/.test(options.defaultPath)?profile+'-letters':destination,options.defaultPath)});
const fail = error => { console.error(error instanceof Error ? error.message : 'Electron smoke check failed'); app.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
app.on('browser-window-created', (_event, window) => {
  if(window.webContents.session!==require('electron').session.defaultSession)return;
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
        if (await evaluate('Boolean('+expression+')')) return;
        await new Promise(done => setTimeout(done, 75));
      }
      throw new Error('Timed out waiting for ' + expression);
    }
    await until("document.querySelector('header img')?.naturalWidth > 0");
    const original = readFileSync(resolve('resources/branding/letterhead.svg'));
    assert.equal(await evaluate("window.hr.branding().then(value=>value === " +
      JSON.stringify('data:image/svg+xml;base64,' + original.toString('base64'))+')'), true);
    const heading=text=>until("document.querySelector('h1')?.textContent === "+JSON.stringify(text));
    async function fill(values){
      await evaluate(`Object.entries(${JSON.stringify(values)}).forEach(([name,value])=>{
        document.querySelector('[name="'+name+'"]').value=value;
      });document.querySelector('form').requestSubmit();`);
    }
    const login={username:'fictional.admin',password:'Fictional passphrase for smoke'};
    const loginForm=async()=>{await heading('Sign in');await fill(login);await heading('Dashboard');};
    assert.equal(await evaluate("window.hr.personnel.search({}).then(()=>false,()=>true)"),true);
    if(process.argv[3]!=='restart'){
      await heading('Set up administrator');await fill({...login,name:'Example Administrator',confirmation:login.password});
      await heading('Save your recovery codes');await until("document.querySelectorAll('code').length===8");
      await evaluate("document.querySelector('[type=checkbox]').click()");
      await evaluate("document.querySelector('section button').click()");
    }
    assert.equal(await evaluate("window.hr.leave.config(null).then(()=>false,()=>true)"),true);
    if(process.env.BAROJU_UI_REVIEW==='1' && process.argv[3]==='create'){await heading('Sign in');await capture('ui-login');}
    assert.equal(await evaluate("window.hr.documents.catalog(null).then(()=>false,()=>true)"),true);
    await loginForm();
    await until("document.querySelector('.metric') !== null");
    mkdirSync(resolve('out','screenshots'),{recursive:true});
    async function capture(name){
      mkdirSync(resolve('out','screenshots'),{recursive:true});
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
    if(process.argv[3]==='signature'){await require('./signature-smoke.cjs')({evaluate,until,click,capture,contents,loginForm,profile,password:login.password,resize:(w,h)=>window.setSize(w,h)});app.quit();return;}
    if(process.argv[3]==='correction'){await require('./correction-smoke.cjs')({evaluate,until,click,capture,fill,profile,password:login.password,resize:(w,h)=>window.setSize(w,h)});app.quit();return;}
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
      await click('Add employee');
      const {units}=await personnel('masters',null);
      await until("document.querySelector('select[name=department]').options.length>1");
      await fill({employeeNo:'PHASE0-TEST',firstName:'Fictional',surname:'Example',commencement:'2025-01-01',department:units.find(unit=>unit.kind==='department').id,
        position:units.find(unit=>unit.kind==='position').id,site:units.find(unit=>unit.name==='Demo North').id,contractType:'Fixed term',contractStart:'2025-01-01',expiry:'2025-06-30'});
      await until("document.querySelector('.identity h2')?.textContent==='Fictional Example'");
      await click('Personal information');await click('Edit employee information');
      await fill({preferredName:'Demo'});await until("!document.querySelector('input[name=preferredName]')");
      const {rows}=await personnel('search',{search:'PHASE0'}),employee=rows[0].id;
      await personnel('lifecycle',{employee,action:'Work-site transfer',effective:'2025-06-01',reason:'Synthetic move',assignment:{department:rows[0].departmentId,position:rows[0].positionId,site:units.find(unit=>unit.name==='Demo South').id}});
      await personnel('lifecycle',{employee,action:'Contract renewal',effective:'2025-07-01',reason:'Synthetic renewal',contract:{type:'Fixed term',start:'2025-07-01',expiry:'2027-07-01'}});
      await personnel('compensation',{employee,value:{basic:250000,currency:'BWP',start:'2025-07-01',reason:'Synthetic rate',allowances:[{name:'Transport',amount:5000}]}});
      writeFileSync(join(profile,'fictional.pdf'),'%PDF-1.4\nFictional test fixture\n%%EOF');
      await personnel('attach',{employee,title:'Fictional agreement',category:'Employment contract'});
    }
    await click('Register');await until("document.querySelector('tbody')?.textContent.includes('PHASE0-TEST') && document.querySelector('tbody')?.textContent.includes('Fictional Example')");
    await evaluate(`const input=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'PHASE0');input.dispatchEvent(new Event('input',{bubbles:true}));`);
    const {rows}=await personnel('search',{search:'PHASE0',status:'Active'});assert.equal(rows.length,1);
    await capture('phase2-register');await click('Fictional Example');await until("document.querySelector('.identity h2')?.textContent==='Fictional Example'");
    await capture('phase2-profile');
    const record=await personnel('profile',rows[0].id);
    assert.equal(record.personal.preferredName,'Demo');assert.equal(record.row.site,'Demo South');assert.equal(record.contracts.length,2);
    assert.equal(record.documents.length,1);assert.equal(record.events.length,3);
    async function leave(method,input){return evaluate('window.hr.leave.'+method+'('+JSON.stringify(input)+')');}
    const employee=rows[0].id, type=1,day=1000000;
    if(process.argv[3]==='create'){
      await leave('saveType',{name:'Example roster leave',active:true,settings:{description:'Fictional smoke policy',paid:true,tracked:true,accrues:true,approval:true,document:false,minimum:day/2,maximum:10*day,half:true,negative:false,carry:false}});
      const period={start:'2025-01-01',end:'2025-02-28'};
      const {id:version}=await leave('policy',{type,name:'Example policy',...period,confirmed:true,rules:{method:'Monthly',annual:12*day,cycle:'Calendar year',timing:'Period end',prorate:true,rounding:'Nearest',increment:1,carryLimit:null,expiryDays:null,cap:null,statuses:['Active'],contract:'',excludeUnpaid:false,holidays:'Count rostered holidays'}});
      await leave('assign',{version,employee,...period});
      const {id:schedule}=await leave('schedule',{name:'Demo weekly',anchor:'2025-01-06',pattern:'1111100'});
      await leave('roster',{employee,schedule,...period});
      writeFileSync(join(profile,'employees.csv'),'employeeNo,leaveType,effective,days,source\nPHASE0-TEST,Example roster leave,2025-01-01,5,Synthetic opening');
      const opening=await leave('previewImport',{kind:'Opening'});assert.equal(opening.total,1);assert.ok(opening.token);
      assert.equal((await leave('balance',{employee,type,date:period.start})).rows[0].posted,0);
      assert.equal((await leave('commitImport',opening.token)).total,1);
      const runs=await leave('process',{through:period.end,preview:false});assert.equal(runs.total,2);
      const {id}=await leave('create',{input:{employee,type,start:'2025-02-10',end:'2025-02-10',part:'Full',requested:'2025-02-01',document:record.documents[0].id,notes:'Synthetic private note'},status:'Pending'});
      await leave('decision',{request:id,action:'Approve',officer:'Fictional supervisor',reason:'',preview:(await leave('detail',id)).token});
    }
    assert.equal((await leave('detail',1)).rows[0].status,'Approved');
    const bal=await leave('balance',{employee,type,date:'2025-02-28'});
    assert.equal(bal.rows[0].posted,5967742);
    assert.equal((await leave('calendarView',{from:'2025-02-01',to:'2025-02-28'})).rows[0].name,'Fictional Example');
    await click('Leave Management');await until("document.querySelector('h2')?.textContent==='Leave dashboard'");
    await capture('phase3-dashboard');await click('New request');await capture('phase3-request');
    await click('Balances');await until("document.querySelector('[name=type]')?.options.length>1");
    await fill({employee,type,date:'2025-02-28'});await until("document.querySelector('.balance-amount')?.textContent==='5.97'");assert.ok(await evaluate("Array.from(document.querySelectorAll('details')).some(d=>d.textContent.includes('Exact reconciliation values')&&d.textContent.includes('5.967742'))"));assert.ok(await evaluate("document.querySelector('.balance-amount')?.textContent==='5.97'"));await capture('phase3-balance');
    await click('Calendar');await evaluate("const field=document.querySelector('[type=month]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'2025-02');field.dispatchEvent(new Event('change',{bubbles:true}));field.dispatchEvent(new Event('input',{bubbles:true}));");
    await until("document.querySelector('.leave-month')?.textContent.includes('Fictional Example')");await capture('phase3-calendar');
    if(process.argv[3]!=='create'){
      await leave('decision',{request:1,action:'Cancel',reason:'Synthetic change',officer:''});
      assert.equal((await leave('balance',{employee,type,date:'2025-02-28'})).rows[0].posted,6967742);
    }
    if(process.argv[3]==='create'){
      await require('./document-smoke.cjs').create({evaluate,until,click,capture,employee,password:login.password,resize:(w,h)=>window.setSize(w,h)});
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
      assert.equal((await leave('detail',1)).rows[0].status,'Cancelled');
      assert.equal((await leave('balance',{employee,type,date:'2025-02-28'})).rows[0].posted,6967742);
      await require('./document-smoke.cjs').restored({evaluate,employee});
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
      const exported=await leave('export',{kind:'Transactions',filter:{employee},confirmed:true});assert.ok(exported.message.includes('rows exported'));
      const sheetRows=await readSheet(join(destination,'leave-transactions.xlsx'));
      assert.ok(sheetRows[0].includes('units (days)'));assert.ok(sheetRows.flat().includes('Reversal'));assert.equal(JSON.stringify(sheetRows).includes('Synthetic private note'),false);
      assert.deepEqual(await readSheet(join(destination,'employee-register.xlsx')),[['employeeNo','fullName'],['SMOKE-IMPORT','Synthetic Import']]);
    }
    if(process.env.BAROJU_UI_REVIEW==='1' && process.argv[3]==='restart'){
      await require('./ui-review.cjs')({contents,window,evaluate,until,click,personnel,leave,fill,capture,employee:rows[0].id});
    }
    assert.equal(await evaluate("performance.getEntriesByType('resource').some(entry => /^https?:/.test(entry.name))"), false);
    app.quit();
  });
});
require('../out/main/index.js');
