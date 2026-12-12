import {dialog,ipcMain,type BrowserWindow,type IpcMainInvokeEvent} from 'electron';
import {randomUUID} from 'node:crypto';
import {extname} from 'node:path';
import {z} from 'zod';
import * as model from '../shared/personnel';
import {Personnel,PersonnelError,reject} from './personnel';
import {EmploymentCorrections} from './employment-corrections';
import {attach,documentBytes,fileInfo,writeSelected} from './personnel-files';
import {commitRows,exportRows,readRows,safeCell,validateRows,workbook} from './sheets';

export function personnelIPC(store:Personnel,window:()=>BrowserWindow,authorize:(event:IpcMainInvokeEvent)=>void,busy:()=>boolean,privateRoots:string[]){
  const auth=store.auth;
  type Staged={token:string;epoch:number;rows:string[][];mapping?:z.output<typeof model.mapping>};
  let staged:Staged|undefined;
  function checked(token:string){
    if(!staged||staged.token!==token||staged.epoch!==auth.active())return reject('Preview expired. Open the file again.');
    return staged;
  }
  function guard(epoch:number){auth.same(epoch);if(busy())reject('Backup operation in progress.');}
  async function choose(extensions:string[]){const epoch=auth.active();
    const result=await dialog.showOpenDialog(window(),{properties:['openFile'],filters:[{name:'Supported files',extensions}]});guard(epoch);
    return result.canceled?null:result.filePaths[0];}
  async function destination(name:string,extensions:string[]){const epoch=auth.active();
    const result=await dialog.showSaveDialog(window(),{defaultPath:name,filters:extensions.map(ext=>({name:ext.toUpperCase(),extensions:[ext]}))});guard(epoch);
    return result.canceled?null:result.filePath;}
  type Key=keyof typeof model.requests;
  function register<K extends Key>(key:K,work:(input:z.output<(typeof model.requests)[K]>)=>unknown){
    ipcMain.handle('personnel:'+key,async(event,...args)=>{
      authorize(event);guard(auth.active());
      const parsed=z.tuple([model.requests[key]]).safeParse(args);
      if(!parsed.success)throw new Error('Check the selected fields.');
      try{return await work(parsed.data[0] as z.output<(typeof model.requests)[K]>);}
      catch(error){throw new Error(error instanceof PersonnelError?error.message:'Personnel operation failed. Check the entry and try again.');}
    });
  }
  register('search',query=>store.search(query));register('profile',id=>store.profile(id));register('register',input=>store.create(input));
  register('masters',()=>store.masters());register('saveMaster',value=>store.saveMaster(value));register('numbering',value=>store.numbering(value));
  const corrections=new EmploymentCorrections(store);
  register('previewCorrection',input=>corrections.preview(input));
  register('correct',async value=>{const epoch=auth.active();await auth.reauthenticate(value.password);guard(epoch);corrections.commit(value);});
  register('personal',input=>store.personal(input.employee,input.value));register('contact',input=>store.contact(input.employee,input.value));
  register('archive',input=>store.archive(input.employee,input.archived,input.reason));register('lifecycle',input=>store.lifecycle(input));
  register('compensation',input=>store.compensation(input.employee,input.value));register('asOf',input=>store.asOf(input.employee,input.date));register('dashboard',()=>store.dashboard());
  register('attach',async input=>{const path=await choose(['pdf','jpg','jpeg','png']);if(!path)return false;attach(store,input,path);return true;});
  register('archiveDocument',id=>{const doc=fileInfo(store,id);store.raw.transaction(()=>{
    store.raw.prepare('UPDATE employee_files SET archived=1 WHERE id=?').run(id);auth.log('employee.document.archive','employee','success',doc.employee);
  })();});
  register('exportDocument',async input=>{
    const epoch=auth.active(),doc=fileInfo(store,input.id);
    if(doc.archived)reject('Archived documents cannot be exported.');
    if(doc.category==='Medical fitness')await auth.reauthenticate(input.current);
    guard(epoch);const path=await destination('employee-document'+doc.ext,[doc.ext.slice(1)]);if(!path)return false;
    if(fileInfo(store,input.id).archived)reject('Document was archived.');
    writeSelected(path,documentBytes(store,input.id),doc.ext,privateRoots);auth.log('employee.document.export','employee','success',doc.employee);return true;
  });
  register('template',async()=>{const epoch=auth.active(),path=await destination('employee-import.xlsx',['xlsx']);if(!path)return false;
    const bytes=await workbook([[...model.mappingFields]]);guard(epoch);writeSelected(path,bytes,'.xlsx',privateRoots);return true;});
  register('openSheet',async()=>{const epoch=auth.active(),path=await choose(['xlsx','csv']);if(!path)return null;
    const rows=await readRows(path);guard(epoch);staged={epoch,token:randomUUID(),rows};return {token:staged.token,headers:rows[0]};});
  register('preview',input=>{const preview=checked(input.token);preview.mapping=undefined;
    const result=validateRows(store,preview.rows,input.mapping);if(!result.errors.length)preview.mapping=input.mapping;
    return {count:preview.rows.length-1,errors:result.errors,sample:result.records.slice(0,20).map(row=>[row.employeeNo,row.personal.firstName,row.personal.surname,row.commencement])};
  });
  register('commit',token=>{const preview=checked(token);if(!preview.mapping)reject('Validate every row first.');
    const count=commitRows(store,preview.rows,preview.mapping);
    staged=undefined;return count;
  });
  register('cancel',token=>{if(staged?.token===token)staged=undefined;});
  register('exportSheet',async input=>{
    const epoch=auth.active(),path=await destination('employee-register.xlsx',['xlsx','csv']);if(!path)return 0;
    const rows=exportRows(store,input),ext=extname(path).toLowerCase();if(!['.csv','.xlsx'].includes(ext))reject('Choose XLSX or CSV.');
    const bytes=ext==='.xlsx'?await workbook(rows):Buffer.from('\uFEFF'+rows.map(row=>row.map(value=>'"'+safeCell(value).replaceAll('"','""')+'"').join(',')).join('\r\n'));
    guard(epoch);writeSelected(path,bytes,ext,privateRoots);auth.log('employee.export','register');return rows.length-1;
  });
  return ()=>{staged=undefined;};
}
