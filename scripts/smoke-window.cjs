const { app, dialog } = require('electron');
const { resolve,join } = require('node:path');
const { readFileSync,readdirSync,mkdirSync,writeFileSync } = require('node:fs');
const assert = require('node:assert/strict');
app.setPath('userData', process.argv[2]);
app.setAppPath(resolve('.'));
const profile=process.argv[2], destination=profile+'-exports';
mkdirSync(destination,{recursive:true});
dialog.showOpenDialog=async (_parent,options)=>({canceled:false,filePaths:[options.properties.includes('openDirectory')?
  destination:join(destination,readdirSync(destination).find(name=>name.endsWith('.brj')))]});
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
        document.querySelector('input[name="'+name+'"]').value=value;
      });document.querySelector('form').requestSubmit();`);
    }
    const login={username:'fictional.admin',password:'Fictional passphrase for smoke'};
    const loginForm=async()=>{await heading('Sign in');await fill(login);await heading('Dashboard');};
    assert.equal(await evaluate("window.hr.listEmployees().then(()=>false,()=>true)"),true);
    if(process.argv[3]==='create'){
      await heading('Set up administrator');await fill({...login,name:'Example Administrator',confirmation:login.password});
      await heading('Save your recovery codes');await until("document.querySelectorAll('code').length===8");
      await evaluate("document.querySelector('[type=checkbox]').click()");
      await evaluate("document.querySelector('section button').click()");
    }
    await loginForm();
    await until("document.querySelector('.metric') !== null");
    mkdirSync(resolve('out','screenshots'),{recursive:true});
    writeFileSync(resolve('out','screenshots','phase1-dashboard.png'),(await contents.capturePage()).toPNG());
    for (const page of ['Leave Management','Documents','Reports','Audit Logs','Backup & Restore','Settings','Dashboard','Employees']) {
      const title = JSON.stringify(page);
      await evaluate("Array.from(document.querySelectorAll('aside button')).find(button => button.textContent === " + title + ").click()");
      await until("document.querySelector('h1').textContent === " + title);
    }
    await until("Boolean(document.querySelector('form'))");
    if (process.argv[3] === 'create') {
      await evaluate(`Array.from(document.querySelectorAll('input')).forEach((input, index) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,
          ['PHASE0-TEST', 'Fictional Example', 'Test position', 'Demo site'][index]);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }); document.querySelector('form').requestSubmit()`);
    }
    await until("document.querySelector('tbody')?.textContent.includes('PHASE0-TESTFictional Example')");
    if(process.argv[3]==='create'){
      await evaluate("window.hr.lock()");await heading('Workspace locked');
      assert.equal(await evaluate("window.hr.listEmployees().then(()=>false,()=>true)"),true);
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
      await evaluate("window.hr.addEmployee({employeeNo:'AFTER',fullName:'Fictional Later',position:'Test',site:''})");
      assert.equal(await evaluate('window.hr.restore('+JSON.stringify({passphrase,current:login.password})+')'),true);
      await loginForm();
      const numbers=await evaluate("window.hr.listEmployees().then(rows=>rows.map(row=>row.employeeNo))");
      assert.deepEqual(numbers,['PHASE0-TEST']);
    }
    assert.equal(await evaluate("performance.getEntriesByType('resource').some(entry => /^https?:/.test(entry.name))"), false);
    app.quit();
  });
});
require('../out/main/index.js');
