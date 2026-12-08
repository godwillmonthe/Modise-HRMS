import {app,BrowserWindow,ipcMain,session} from 'electron';
import {join} from 'node:path';
import {mkdirSync,readFileSync} from 'node:fs';
import {openDb,employees} from './db';
import {employeeInput} from '../shared/schema';
let win:BrowserWindow|null=null;
if(!app.requestSingleInstanceLock()) app.quit(); else {
app.on('second-instance',()=>{win?.restore();win?.focus();});
app.whenReady().then(()=>{
 const dir=join(app.getPath('userData'),'database');mkdirSync(dir,{recursive:true});const {db,raw}=openDb(join(dir,'baroju.db'));
 app.on('will-quit',()=>raw.close());
 const guard=(event:Electron.IpcMainInvokeEvent)=>{if(!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame)throw new Error('Unauthorized sender');};
 ipcMain.handle('employees:list',e=>{guard(e);return db.select().from(employees).all();});
 ipcMain.handle('employees:add',(e,input:unknown)=>{guard(e);return db.insert(employees).values(employeeInput.parse(input)).returning().get();});
 ipcMain.handle('branding:get',e=>{guard(e);const path=join(app.isPackaged?process.resourcesPath:app.getAppPath(),app.isPackaged?'branding':'resources/branding','letterhead.svg');return 'data:image/svg+xml;base64,'+readFileSync(path).toString('base64');});
 session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 win=new BrowserWindow({width:1200,height:800,minWidth:850,minHeight:600,webPreferences:{preload:join(__dirname,'../preload/index.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 if(!app.isPackaged && process.env.ELECTRON_RENDERER_URL)win.loadURL(process.env.ELECTRON_RENDERER_URL);else win.loadFile(join(__dirname,'../renderer/index.html'));
 win.on('closed',()=>{win=null;});
});app.on('window-all-closed',()=>app.quit());}
