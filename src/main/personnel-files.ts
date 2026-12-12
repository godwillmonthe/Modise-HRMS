import {createHash,randomUUID} from 'node:crypto';
import {openSync,closeSync,fstatSync,readSync,realpathSync,lstatSync,writeFileSync} from 'node:fs';
import {basename,dirname,extname,isAbsolute,relative,resolve,sep} from 'node:path';
import type {z} from 'zod';
import {documentMeta} from '../shared/personnel';
import {Personnel,reject} from './personnel';

export function local(path:string){
  if(!isAbsolute(path)||/^[/\\]{2}/.test(path)||path.slice(2).includes(':'))reject('Choose a local file.');
}
export function readSelected(path:string,limit:number){
  local(path);
  if(lstatSync(path).isSymbolicLink()||resolve(realpathSync(path)).toLowerCase()!==resolve(path).toLowerCase())reject('Linked files are unsupported.');
  const fd=openSync(path,'r');
  try{const stat=fstatSync(fd);if(!stat.isFile()||stat.size===0||stat.size>limit)reject('File exceeds the supported size or is empty.');
    const data=Buffer.alloc(stat.size);let offset=0;
    while(offset<data.length){const count=readSync(fd,data,offset,data.length-offset,null);if(!count)reject('File changed during import.');offset+=count;}
    if(fstatSync(fd).size!==stat.size)reject('File changed during import.');return data;
  }finally{closeSync(fd);}
}
export function writeSelected(path:string,data:Buffer,ext:string,privateRoots:string[]){
  local(path);
  if(extname(path).toLowerCase()!==ext||/[. ]$/.test(basename(path))||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(basename(path)))reject('Choose a new file with the indicated extension.');
  const parent=realpathSync(dirname(path));
  for(const root of privateRoots){
    const diff=relative(realpathSync(root),parent);
    if(!isAbsolute(diff)&&diff!=='..'&&!diff.startsWith('..'+sep))reject('Export outside the managed application folders.');
  }
  writeFileSync(path,data,{flag:'wx',mode:0o600,flush:true});
}
export function attach(store:Personnel,input:z.output<typeof documentMeta>,path:string){
  if(store.row(input.employee).archived)reject('Restore the employee before attaching files.');
  const ext=extname(path).toLowerCase(),content=readSelected(path,5*1024*1024);
  const signatures:Record<string,string>={'.pdf':'255044462d','.png':'89504e470d0a1a0a','.jpg':'ffd8ff','.jpeg':'ffd8ff'};
  if(!signatures[ext]||!content.subarray(0,8).toString('hex').startsWith(signatures[ext]))reject('Select a PDF, PNG or JPEG matching its extension.');
  const hash=createHash('sha256').update(content).digest('hex');
  store.raw.transaction(()=>{
    const used=store.raw.prepare('SELECT (SELECT coalesce(sum(size),0) FROM employee_files)+(SELECT coalesce(sum(length(pdf)),0) FROM doc_issued)+(SELECT coalesce(sum(length(content)),0) FROM doc_stamps)+(SELECT coalesce(sum(length(content)),0) FROM doc_signatures)').pluck().get() as number;
    if(used+content.length>32*1024*1024)reject('Managed attachment storage limit reached.');
    store.raw.prepare(`INSERT INTO employee_files(employee,storage,title,category,issued,expiry,created,ext,size,hash,version,content)
      SELECT @employee,@storage,@title,@category,@issued,@expiry,@created,@ext,@size,@hash,coalesce(max(version),0)+1,@content FROM employee_files WHERE employee=@employee AND title=@title AND category=@category`).run({...input,storage:randomUUID(),created:new Date().toISOString(),ext,size:content.length,hash,content});
    store.auth.log('employee.document.attach','employee','success',input.employee);
  })();
}
export function fileInfo(store:Personnel,id:number){
  const row=store.raw.prepare('SELECT employee,category,ext,archived FROM employee_files WHERE id=?').get(id) as {employee:number;category:string;ext:string;archived:number}|undefined;
  return row??reject('Document missing.');
}
export function documentBytes(store:Personnel,id:number){
  const row=store.raw.prepare('SELECT content,hash FROM employee_files WHERE id=?').get(id) as {content:Buffer;hash:string};
  if(createHash('sha256').update(row.content).digest('hex')!==row.hash)reject('Document integrity check failed.');return row.content;
}
