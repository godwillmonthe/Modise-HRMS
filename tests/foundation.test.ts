import {describe,it,expect,afterEach,beforeEach} from 'vitest';
import Database from 'better-sqlite3';
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openDb} from '../src/main/db';
import {migrate} from '../src/main/migrations';
import {Foundation,matches} from '../src/main/foundation';
import {Vault,decode,encode,resolveRestore} from '../src/main/vault';
import {setup} from '../src/shared/foundation';

const admin={name:'Fictional Administrator',username:'test',password:'Synthetic password 123'};
const passphrase='Fictional backup password';
let home:string,external:string,raw:Database.Database,auth:Foundation,clock:number;
async function signIn(){const codes=await auth.provision(admin);auth.acknowledge();await auth.signIn(admin.username,admin.password);return codes;}
beforeEach(async()=>{
  home=mkdtempSync(join(tmpdir(),'baroju-unit-'));external=mkdtempSync(join(tmpdir(),'baroju-destination-'));
  raw=(await openDb(join(home,'db'))).raw;clock=Date.now();auth=new Foundation(raw,()=>{},()=>clock);
});
afterEach(()=>{if(raw.open)raw.close();rmSync(home,{recursive:true,force:true});rmSync(external,{recursive:true,force:true});});

describe('provisioning and session boundary',()=>{
  it('validates long passphrases and confirmations',()=>{
    expect(setup.safeParse({...admin,password:'too short',confirmation:'too short'}).success).toBe(false);
    expect(setup.safeParse({...admin,confirmation:'different value'}).success).toBe(false);
    expect(setup.safeParse({...admin,confirmation:admin.password}).success).toBe(true);
  });
  it('requires acknowledgement, rejects duplicate setup and verifies the stored hash',async()=>{
    expect(()=>auth.active()).toThrow();const codes=await auth.provision(admin);
    expect(()=>auth.active()).toThrow();expect(codes).toHaveLength(8);
    const user=raw.prepare('SELECT password FROM users').get() as {password:string};
    expect(await matches(admin.password,user.password)).toBe(true);expect(await matches('wrong',user.password)).toBe(false);
    await expect(auth.provision(admin)).rejects.toThrow();auth.acknowledge();
    const stored=JSON.stringify(raw.prepare('SELECT * FROM recovery').all());expect(stored).not.toContain(codes[0]);
    expect(auth.state()).toBe('login');
  });
  it('persists progressive throttling across connection restart',async()=>{
    await signIn();auth.logout();await expect(auth.signIn('test','wrong')).rejects.toThrow();
    raw.close();raw=(await openDb(join(home,'db'))).raw;auth=new Foundation(raw,()=>{},()=>clock);
    await expect(auth.signIn('test',admin.password)).rejects.toThrow();clock+=1100;
    await expect(auth.signIn('test','wrong again')).rejects.toThrow();clock+=1100;
    await expect(auth.signIn('test',admin.password)).rejects.toThrow();clock+=1100;
    await auth.signIn('test',admin.password);expect(auth.state()).toBe('active');
  });
  it('locks on timeout, unlocks and expires previous session generations',async()=>{
    await signIn();const initial=auth.active();auth.save({...auth.settings(),timeout:1,appearance:'dark'});
    expect(new Foundation(raw).settings().appearance).toBe('dark');
    clock+=60001;expect(()=>auth.active()).toThrow();expect(auth.state()).toBe('locked');
    await auth.signIn(undefined,admin.password);expect(()=>auth.same(initial)).toThrow();auth.lock();expect(auth.state()).toBe('locked');
  });
  it('changes and recovers passwords, consumes codes and redacts audit records',async()=>{
    const codes=await signIn();await auth.change(admin.password,'New fictional password');expect(()=>auth.active()).toThrow();
    await auth.signIn('test','New fictional password');auth.logout();await auth.recover('test',codes[0],admin.password);
    await expect(auth.recover('test',codes[0],admin.password)).rejects.toThrow();
    const rows=auth.audit('password','','','',0);expect(rows.length).toBe(3);
    for(const secret of [...codes,admin.password,'New fictional password'])expect(JSON.stringify(rows)).not.toContain(secret);
  });
});
describe('schema versioning',()=>{
  it('preserves existing rows, creates a pre-upgrade snapshot and reopens idempotently',async()=>{
    const path=join(home,'legacy');const legacy=new Database(path);
    legacy.exec('CREATE TABLE employees(id INTEGER PRIMARY KEY AUTOINCREMENT,employee_no TEXT UNIQUE,full_name TEXT,position TEXT,site TEXT)');
    legacy.prepare('INSERT INTO employees VALUES(1,?,?,?,?)').run('TEST','Example','Test','');legacy.close();
    const opened=await openDb(path);
    try{expect(opened.raw.prepare('SELECT full_name FROM employees').pluck().get()).toBe('Example');migrate(opened.raw);
      expect(readdirSync(home).some(name=>name.startsWith('legacy.before-v1'))).toBe(true);}finally{opened.raw.close();}
  });
  it('rolls back failed migrations and refuses newer versions',()=>{
    const broken=new Database(':memory:');try{broken.exec('CREATE TABLE users(id INTEGER)');
      expect(()=>migrate(broken)).toThrow();expect(broken.pragma('user_version',{simple:true})).toBe(0);
      expect(broken.prepare("SELECT name FROM sqlite_master WHERE name='migrations'").get()).toBeUndefined();
      broken.pragma('user_version=200');expect(()=>migrate(broken)).toThrow('Unsupported');
    }finally{broken.close();}
  });
});
describe('encrypted recovery',()=>{
  it('rolls back an interrupted directory exchange before opening the workspace',()=>{
    const id=randomUUID(),stage=join(home,'restore-'+id);
    mkdirSync(join(stage,'old-documents'),{recursive:true});writeFileSync(join(stage,'old-documents','original'),'original');
    mkdirSync(join(home,'documents'));mkdirSync(join(home,'issued'));
    writeFileSync(join(home,'restore-journal.json'),JSON.stringify({id,previous:['documents']}));
    resolveRestore(home,raw);
    expect(readFileSync(join(home,'documents','original'),'utf8')).toBe('original');expect(existsSync(join(home,'issued'))).toBe(false);
    expect(existsSync(stage)).toBe(false);
  });
  it('rejects traversal in an authenticated manifest before replacing any records',async()=>{
    await signIn();const vault=new Vault(home,auth),file=join(external,'bad.brj');
    const payload={version:1,files:[{path:'documents/../outside',data:'',sha256:'0'.repeat(64)}]};
    writeFileSync(file,await encode(Buffer.from(JSON.stringify(payload)),passphrase));
    await expect(vault.restore(file,passphrase,admin.password)).rejects.toThrow();
    expect(auth.state()).toBe('active');expect(existsSync(join(home,'outside'))).toBe(false);
    expect(auth.audit('restore.complete','','','failure',0)).toHaveLength(1);
  });
  it('rejects wrong keys, modified ciphertext and malformed envelopes',async()=>{
    const blob=await encode(Buffer.from('fictional payload'),passphrase);
    await expect(decode(blob,'incorrect')).rejects.toThrow();blob[52]^=1;
    await expect(decode(blob,passphrase)).rejects.toThrow();await expect(decode(Buffer.alloc(51),passphrase)).rejects.toThrow();
  });
  it('preserves the live workspace on failed restore and restores files, records and sign-in boundary',async()=>{
    await signIn();const vault=new Vault(home,auth),documents=join(home,'documents');mkdirSync(documents);
    writeFileSync(join(documents,'test.txt'),'fictional original');await vault.create(external,passphrase);
    const file=join(external,readdirSync(external)[0]);raw.prepare('INSERT INTO employees VALUES(1,?,?,?,?)').run('LATER','Example','Test','');
    writeFileSync(join(documents,'test.txt'),'later');
    await expect(vault.restore(file,'wrong passphrase',admin.password)).rejects.toThrow();
    expect(raw.prepare('SELECT count(*) FROM employees').pluck().get()).toBe(1);
    expect(readFileSync(join(documents,'test.txt'),'utf8')).toBe('later');
    await vault.restore(file,passphrase,admin.password);
    expect(raw.prepare('SELECT count(*) FROM employees').pluck().get()).toBe(0);
    expect(readFileSync(join(documents,'test.txt'),'utf8')).toBe('fictional original');
    expect(()=>auth.active()).toThrow();expect(readdirSync(join(home,'backups'))).toHaveLength(1);
  },15000);
});
