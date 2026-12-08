import { app, BrowserWindow, dialog, ipcMain, powerMonitor, safeStorage, session } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { employeeInput } from '../shared/schema';
import { employees, openDb } from './db';
import { developmentOrigin } from './policy';
import * as schema from '../shared/foundation';
import { Foundation } from './foundation';
import { Vault, resolveRestore } from './vault';

let window: BrowserWindow | null = null;

async function start() {
  const directory = join(app.getPath('userData'), 'database');
  mkdirSync(directory, { recursive: true });
  const { db, raw } = await openDb(join(directory, 'baroju.db'));
  const home=app.getPath('userData');
  resolveRestore(home,raw);
  const auth=new Foundation(raw,()=>window?.webContents.send('session:changed'));
  const vault=new Vault(home,auth);
  const schedulePath=join(home,'scheduled-backup.dpapi');
  const forgetSchedule=()=>rmSync(schedulePath,{force:true});
  const schedule=z.strictObject({folder:z.string().min(1).max(32767),passphrase:z.string().min(12).max(1024),anchor:z.uuid()});
  const scheduleTimer=setInterval(async()=>{
    if(auth.state()!=='active'||vault.busy||!vault.due()||!existsSync(schedulePath))return;
    try{
      const epoch=auth.active();
      const decrypted=await safeStorage.decryptStringAsync(readFileSync(schedulePath));
      auth.same(epoch);
      const plan=schedule.parse(JSON.parse(decrypted.result));
      if(!raw.prepare('SELECT id FROM backups WHERE id=?').get(plan.anchor)){forgetSchedule();return;}
      await vault.create(plan.folder,plan.passphrase);
    }catch{auth.log('backup.scheduled','backup','failure');}
  },60000);
  app.on('will-quit',()=>clearInterval(scheduleTimer));
  powerMonitor.on('suspend',()=>auth.lock());
  powerMonitor.on('lock-screen',()=>auth.lock());
  const timer=setInterval(()=>auth.state(),1000);
  app.on('will-quit',()=>clearInterval(timer));
  app.on('will-quit', () => raw.close());

  const devURL = !app.isPackaged && process.env.ELECTRON_RENDERER_URL;
  const origin = devURL ? developmentOrigin(devURL) : undefined;
  const documentURL = origin ? origin + '/' : pathToFileURL(join(__dirname, '../renderer/index.html')).href;

  function authorize(event: Electron.IpcMainInvokeEvent) {
    if (!window || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== documentURL) {
      throw new Error('Unauthorized sender');
    }
  }

  const empty = z.tuple([]);
  function handle<T>(channel:string, argsSchema:z.ZodType<T>, protectedOperation:boolean, work:(input:T)=>unknown) {
    ipcMain.handle(channel, async(event,...args)=>{
      authorize(event);
      if(protectedOperation)auth.active();
      const parsed=argsSchema.safeParse(args);
      if(!parsed.success)throw new Error('Check the entered values');
      try{return await work(parsed.data);}catch{throw new Error(channel.startsWith('auth:')?'Authentication failed':'Operation could not be completed');}
    });
  }
  handle('auth:state',empty,false,()=>auth.state());
  handle('auth:setup',z.tuple([schema.setup]),false,([input])=>auth.provision(input));
  handle('auth:login',z.tuple([schema.credentials]),false,([input])=>auth.signIn(input.username,input.password));
  handle('auth:ack',empty,false,()=>auth.acknowledge());
  handle('auth:logout',empty,true,()=>auth.logout());
  handle('auth:lock',empty,true,()=>auth.lock());
  handle('auth:unlock',z.tuple([z.string().min(1).max(1024)]),false,([password])=>auth.signIn(undefined,password));
  handle('auth:change',z.tuple([schema.change]),true,([input])=>auth.change(input.current,input.password));
  handle('auth:recover',z.tuple([schema.recovery]),false,([input])=>auth.recover(input.username,input.code,input.password));
  handle('settings:get',empty,true,()=>auth.settings());
  handle('settings:save',z.tuple([schema.preferences]),true,([value])=>{
    if(vault.busy)throw new Error('Backup in progress');
    auth.save(value);if(value.backupDays===0)forgetSchedule();
  });
  handle('audit:list',z.tuple([schema.filters]),true,([q])=>auth.audit(q.search,q.from,q.to,q.outcome,q.page));
  handle('backup:due',empty,true,()=>vault.due());
  handle('backup:create',z.tuple([schema.backupInput]),true,async([input])=>{
    const epoch=auth.active();
    const choice=await dialog.showOpenDialog(window!,{title:'Choose backup destination',properties:['openDirectory','createDirectory']});
    if(choice.canceled)return false;
    auth.same(epoch);
    if(input.scheduled && (process.platform!=='win32'||!await safeStorage.isAsyncEncryptionAvailable()||!auth.settings().backupDays))throw new Error('Scheduling unavailable');
    auth.same(epoch);
    const anchor=await vault.create(choice.filePaths[0],input.passphrase);
    auth.same(epoch);
    if(input.scheduled){
      const data=await safeStorage.encryptStringAsync(JSON.stringify({folder:choice.filePaths[0],passphrase:input.passphrase,anchor}));
      auth.same(epoch);
      writeFileSync(schedulePath+'.tmp',data,{mode:0o600});renameSync(schedulePath+'.tmp',schedulePath);
    }else forgetSchedule();
    return true;
  });
  handle('backup:restore',z.tuple([schema.restoreInput]),true,async([input])=>{
    const epoch=auth.active();
    const choice=await dialog.showOpenDialog(window!,{title:'Select encrypted backup',properties:['openFile'],filters:[{name:'Baroju backup',extensions:['brj']}]});
    if(choice.canceled)return false;
    auth.same(epoch);await vault.restore(choice.filePaths[0],input.passphrase,input.current);forgetSchedule();return true;
  });
  const registration = z.tuple([employeeInput]);
  ipcMain.handle('employees:list', (event, ...args) => {
    authorize(event);
    auth.active();
    if (!empty.safeParse(args).success) throw new Error('Invalid arguments');
    return db.select().from(employees).all();
  });
  ipcMain.handle('employees:add', (event, ...args) => {
    authorize(event);
    auth.active();
    const result = registration.safeParse(args);
    if(vault.busy)throw new Error('Backup operation in progress');
    if (!result.success) throw new Error('Invalid employee details');
    try {
      return db.transaction(tx=>{
        const employee=tx.insert(employees).values(result.data[0]).returning().get();
        auth.log('employee.create','employee','success',employee.id);
        return employee;
      });
    } catch {
      throw new Error('Employee could not be saved. Check the employee number.');
    }
  });
  ipcMain.handle('branding:get', (event, ...args) => {
    authorize(event);
    if (!empty.safeParse(args).success) throw new Error('Invalid arguments');
    const folder = app.isPackaged ? join(process.resourcesPath, 'branding') :
      join(app.getAppPath(), 'resources/branding');
    return 'data:image/svg+xml;base64,' + readFileSync(join(folder, 'letterhead.svg')).toString('base64');
  });

  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (request, callback) => {
      const requestOrigin = new URL(request.url).origin;
      callback({ cancel: !origin || (requestOrigin !== origin && requestOrigin !== origin.replace('http:', 'ws:')) });
    }
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window = new BrowserWindow({
    width: 1200, height: 800, minWidth: 850, minHeight: 600,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true, devTools: Boolean(origin)
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('before-input-event',()=>auth.activity());
  window.webContents.on('before-mouse-event',()=>auth.activity());
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-redirect', event => event.preventDefault());
  window.on('closed', () => { window = null; });
  return window.loadURL(documentURL);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { window?.restore(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch(() => {
    console.error('Baroju HRMS could not open the local workspace.');
    app.exit(1);
  });
} else {
  app.quit();
}
