import Database from 'better-sqlite3';
import { createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID } from 'node:crypto';
import { existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,lstatSync,renameSync,rmSync,writeFileSync,unlinkSync } from 'node:fs';
import {join,resolve,relative,sep} from 'node:path';
import { z } from 'zod';
import {derive,Foundation} from './foundation';

import {personnelTables,personnelMigration} from './personnel-migration';
import {migrateCorrections} from './correction-migration';
import {docTables,migrateDocuments} from './document-migration';
import {leaveTables,leaveMigration} from './leave-migration';
import {migrate,migration} from './migrations';

const limit=64*1024*1024;
const magic=Buffer.from('BRJHR001');
const roots=['documents','issued'] as const;
const tables=['users','recovery','employees','settings','throttle','audit','backups',...personnelTables,...leaveTables,...docTables.flatMap(t=>t==='doc_issued'?['doc_signatures',t]:[t]),'employment_revisions'] as const;
const entry=z.strictObject({path:z.string().min(1).max(500),sha256:z.string().regex(/^[a-f0-9]{64}$/),data:z.string().max(limit*2)});
const manifest=z.strictObject({version:z.literal(1),files:z.array(entry).min(1).max(2048)});
const sha=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
function safePath(name:string){
  const parts=name.split('/');
  return name==='database.sqlite'||(parts.length>=2 && roots.some(root=>root===parts[0]) && parts.slice(1).every(part=>
    /^[a-zA-Z0-9 _.-]{1,120}$/.test(part)&&!/[. ]$/.test(part)&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)));
}
function pack(name:string,data:Buffer){return {path:name,sha256:sha(data),data:data.toString('base64')};}
function bounded(path:string,max:number){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>max)throw new Error('Invalid backup file');
  return readFileSync(path);
}
export async function encode(data:Buffer,pass:string){
  if(data.length>limit)throw new Error('Backup too large');
  const salt=randomBytes(16),iv=randomBytes(12),key=await derive(pass,salt);
  try{const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(magic);
    const body=Buffer.concat([cipher.update(data),cipher.final()]);
    return Buffer.concat([magic,salt,iv,cipher.getAuthTag(),body]);
  }finally{key.fill(0);}
}
export async function decode(data:Buffer,pass:string){
  if(data.length<=52||data.length>limit+52||!data.subarray(0,8).equals(magic))throw new Error('Invalid backup');
  const key=await derive(pass,data.subarray(8,24));
  try{const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(24,36));cipher.setAAD(magic);cipher.setAuthTag(data.subarray(36,52));
    return Buffer.concat([cipher.update(data.subarray(52)),cipher.final()]);
  }finally{key.fill(0);}
}
function snapshotFiles(home:string,database:Buffer){
  const files=[pack('database.sqlite',database)];let total=database.length;
  function visit(path:string,name:string){
    const stat=lstatSync(path);
    if(stat.isSymbolicLink())throw new Error('Unsupported managed file');
    if(stat.isDirectory()){for(const child of readdirSync(path))visit(join(path,child),name+'/'+child);return;}
    if(!safePath(name)||files.length>=2048||total+stat.size>limit*0.72)throw new Error('Managed files exceed backup limits');
    const data=bounded(path,limit);total+=data.length;files.push(pack(name,data));
  }
  for(const root of roots)if(existsSync(join(home,root)))visit(join(home,root),root);
  return Buffer.from(JSON.stringify({version:1,files}));
}
const journal=z.strictObject({id:z.uuid(),previous:z.array(z.enum(roots)).max(2)});
export function resolveRestore(home:string,raw:Database.Database){
  const marker=join(home,'restore-journal.json');
  if(!existsSync(marker))return;
  const {id,previous}=journal.parse(JSON.parse(bounded(marker,2048).toString()));
  const stage=join(home,'restore-'+id);
  const committed=raw.prepare('SELECT 1 FROM backups WHERE id=?').get('restore-'+id);
  if(!committed)for(const root of roots){
    const old=join(stage,'old-'+root),live=join(home,root);
    if(existsSync(old)){rmSync(live,{recursive:true,force:true});renameSync(old,live);}
    else if(!previous.includes(root))rmSync(live,{recursive:true,force:true});
  }
  unlinkSync(marker);rmSync(stage,{recursive:true,force:true});
}
export class Vault {
  busy=false;
  constructor(readonly home:string,readonly auth:Foundation){}
  due(){
    const days=this.auth.settings().backupDays;
    const row=this.auth.raw.prepare("SELECT max(created) AS stamp FROM backups WHERE length(id)=36").get() as {stamp:string|null};
    return days>0 && (!row.stamp||Date.now()-Date.parse(row.stamp)>=days*86400000);
  }
  private async snapshot(pass:string,folder:string,id:string,check:()=>void){
    const temp=mkdtempSync(join(this.home,'snapshot-'));
    try{
      const db=join(temp,'db');await this.auth.raw.backup(db);
      const data=snapshotFiles(this.home,bounded(db,limit*0.72));
      const encrypted=await encode(data,pass);check();
      const target=join(folder,'baroju-'+id+'.brj');
      writeFileSync(target,encrypted,{flag:'wx',mode:0o600,flush:true});return target;
    }finally{rmSync(temp,{recursive:true,force:true});}
  }
  async create(folder:string,pass:string){
    if(this.busy)throw new Error('Backup operation in progress');
    const epoch=this.auth.active();this.busy=true;
    try{
      const path=relative(this.home,resolve(folder));
      if(!path.startsWith('..'+sep)&&path!=='..'&&!/^\w:/.test(path))throw new Error('Select an external backup directory');
      const id=randomUUID();await this.snapshot(pass,folder,id,()=>this.auth.same(epoch));
      this.auth.raw.transaction(()=>{
        this.auth.raw.prepare('INSERT INTO backups VALUES(?,?)').run(id,new Date().toISOString());
        this.auth.log('backup.create','backup');
      })();
      const known=this.auth.raw.prepare('SELECT id FROM backups WHERE length(id)=36 ORDER BY created DESC').all() as {id:string}[];
      const local=known.filter(row=>z.uuid().safeParse(row.id).success && existsSync(join(folder,'baroju-'+row.id+'.brj')));
      for(const row of local.slice(this.auth.settings().retention))unlinkSync(join(folder,'baroju-'+row.id+'.brj'));
      return id;
    }finally{this.busy=false;}
  }
  async restore(file:string,pass:string,current:string){
    if(this.busy)throw new Error('Backup operation in progress');
    const epoch=this.auth.active();this.busy=true;
    const id=randomUUID(),stage=join(this.home,'restore-'+id),raw=this.auth.raw;
    this.auth.log('restore.attempt','backup');
    let attached=false;
    try{
      await this.auth.reauthenticate(current);
      const body=await decode(bounded(file,limit+52),pass);
      const payload=manifest.parse(JSON.parse(body.toString()));
      mkdirSync(stage);const seen=new Set<string>();
      for(const root of roots)mkdirSync(join(stage,root));
      for(const entry of payload.files){
        if(!safePath(entry.path)||seen.has(entry.path.toLowerCase()))throw new Error('Unsafe manifest');
        seen.add(entry.path.toLowerCase());const data=Buffer.from(entry.data,'base64');
        if(sha(data)!==entry.sha256)throw new Error('Integrity check failed');
        const path=join(stage,entry.path);
        mkdirSync(join(path,'..'),{recursive:true});writeFileSync(path,data,{flag:'wx'});
      }
      if(!seen.has('database.sqlite'))throw new Error('Database missing');
      this.auth.same(epoch);
      const source=join(stage,'database.sqlite');
      const checked=new Database(source,{fileMustExist:true});
      try{
        checked.pragma('trusted_schema=OFF');
        const schema="SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";
        const oldVersion=checked.pragma('user_version',{simple:true});
        if(oldVersion===1||oldVersion===2||oldVersion===3||oldVersion===4||oldVersion===5){
          const reference=new Database(':memory:');
          try{reference.exec(migration);if(Number(oldVersion)>=2)reference.exec(personnelMigration);if(Number(oldVersion)>=3)reference.exec(leaveMigration);if(Number(oldVersion)>=4)migrateDocuments(reference);if(oldVersion===5)migrateCorrections(reference);if(JSON.stringify(reference.prepare(schema).all())!==JSON.stringify(checked.prepare(schema).all()))throw new Error('Unsupported legacy schema');}
          finally{reference.close();}
          checked.pragma('foreign_keys=ON');migrate(checked);
        }
        if(checked.pragma('user_version',{simple:true})!==6||checked.pragma('integrity_check',{simple:true})!=='ok'||
          checked.prepare('PRAGMA foreign_key_check').all().length||JSON.stringify(checked.prepare(schema).all())!==JSON.stringify(raw.prepare(schema).all())||
          !checked.prepare('SELECT 1 FROM users WHERE id=1').get())throw new Error('Incompatible database');
        if(checked.prepare('SELECT count(*) FROM migrations WHERE version IN (1,2,3,4,5,6)').pluck().get()!==6)throw new Error('Invalid migration history');
        const account=checked.prepare('SELECT username,password,name FROM users').get();
        z.strictObject({username:z.string().regex(/^[a-z0-9_.-]{1,80}$/),password:z.string().regex(/^[a-f0-9]{32}\.[a-f0-9]{64}$/),name:z.string().min(1).max(150)}).parse(account);
        for(const file of checked.prepare('SELECT content,size,hash FROM employee_files').iterate() as Iterable<{content:Buffer;size:number;hash:string}>){
          if(file.content.length!==file.size||sha(file.content)!==file.hash)throw new Error('Invalid managed document');
        }
        for(const sql of ['SELECT pdf data,hash FROM doc_issued','SELECT content data,hash FROM doc_stamps','SELECT content data,hash FROM doc_signatures']){
          for(const row of checked.prepare(sql).iterate() as Iterable<{data:Buffer;hash:string}>)if(row.data.length>5*1024*1024||sha(row.data)!==row.hash)throw new Error('Corrupt correspondence archive');
        }
        const archiveSize=checked.prepare('SELECT (SELECT coalesce(sum(length(content)),0) FROM employee_files)+(SELECT coalesce(sum(length(pdf)),0) FROM doc_issued)+(SELECT coalesce(sum(length(content)),0) FROM doc_stamps)+(SELECT coalesce(sum(length(content)),0) FROM doc_signatures)').pluck().get() as number;
        if(archiveSize>32*1024*1024)throw new Error('Managed archive exceeds storage allowance');
        if(checked.prepare('SELECT 1 FROM doc_signatures WHERE length(content)>2097152 OR width NOT BETWEEN 1 AND 2048 OR height NOT BETWEEN 1 AND 2048 OR width*height>2000000 LIMIT 1').get())throw new Error('Invalid signature dimensions or size');
        const invalidSignature=checked.prepare(`SELECT 1 FROM doc_issued i LEFT JOIN doc_signatures s ON s.id=i.signature
          WHERE json_extract(i.snapshot,'$.signature.id') IS NOT i.signature
          OR (i.signature IS NOT NULL AND (i.signer IS NOT s.signer OR json_extract(i.snapshot,'$.signature.hash') IS NOT s.hash
          OR json_extract(i.snapshot,'$.signature.version') IS NOT s.version)) LIMIT 1`).get();
        if(invalidSignature)throw new Error('Inconsistent issued signature');
        new Foundation(checked).settings();
      }finally{checked.close();}
      const safety=join(this.home,'backups');mkdirSync(safety,{recursive:true});
      await this.snapshot(pass,safety,'safety-'+id,()=>this.auth.same(epoch));
      this.auth.same(epoch);
      raw.prepare('ATTACH DATABASE ? AS staged').run(source);attached=true;
      const marker=join(this.home,'restore-journal.json');
      writeFileSync(join(stage,'marker'),JSON.stringify({id,previous:roots.filter(root=>existsSync(join(this.home,root)))}),{flush:true});
      renameSync(join(stage,'marker'),marker);
      raw.transaction(()=>{
        const highWater=raw.prepare('SELECT code,year,next FROM main.doc_sequences').all() as {code:string;year:number;next:number}[];
        for(const table of [...tables].reverse())raw.exec('DELETE FROM main.'+table);
        for(const table of tables)raw.exec('INSERT INTO main.'+table+' SELECT * FROM staged.'+table);
        raw.exec('UPDATE main.doc_config SET recovery=1; UPDATE main.doc_sequences SET verified=0');
        for(const row of highWater)raw.prepare('INSERT INTO main.doc_sequences VALUES(@code,@year,@next,0) ON CONFLICT(code,year) DO UPDATE SET next=max(next,excluded.next),verified=0').run(row);
        raw.prepare('INSERT INTO backups VALUES(?,?)').run('restore-'+id,new Date().toISOString());
        this.auth.log('restore.attempt','backup','success',null,null);
        this.auth.log('restore.complete','backup','success',null,null);
        for(const root of roots){const live=join(this.home,root);
          if(existsSync(live))renameSync(live,join(stage,'old-'+root));renameSync(join(stage,root),live);}
      }).immediate();
      this.auth.invalidate();
    }catch{this.auth.log('restore.complete','backup','failure');throw new Error('Restore failed');}
    finally{
      if(attached)raw.exec('DETACH DATABASE staged');
      resolveRestore(this.home,raw);rmSync(stage,{recursive:true,force:true});this.busy=false;
    }
  }
}
