import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Database from 'better-sqlite3';
import writeXlsx from 'write-excel-file/node';
import {EmploymentCorrections} from '../src/main/employment-corrections';
import {migrateCorrections} from '../src/main/correction-migration';
import {migrateDocuments} from '../src/main/document-migration';
import {leaveMigration} from '../src/main/leave-migration';
import {personnelMigration} from '../src/main/personnel-migration';
import {migration} from '../src/main/migrations';
import {openDb} from '../src/main/db';
import {Foundation} from '../src/main/foundation';
import {Personnel} from '../src/main/personnel';
import {attach,documentBytes,readSelected,writeSelected} from '../src/main/personnel-files';
import {commitRows,csvRows,exportRows,readRows,safeCell,validateRows,workbook} from '../src/main/sheets';
import * as model from '../src/shared/personnel';
import {Vault} from '../src/main/vault';

let home:string,raw:Database.Database,store:Personnel;
const fixture=(no='')=>model.registration.parse({employeeNo:no,personal:{firstName:'Fictional',surname:'Example'},commencement:'2024-01-01',assignment:{}});
beforeEach(async()=>{home=mkdtempSync(join(tmpdir(),'baroju-personnel-'));raw=(await openDb(join(home,'db'))).raw;store=new Personnel(new Foundation(raw));});
afterEach(()=>{if(raw.open)raw.close();rmSync(home,{recursive:true,force:true});});
describe('employee records',()=>{
  it('migrates a v1 record without inventing names or commencement',async()=>{
    const file=join(home,'legacy'),legacy=new Database(file);legacy.exec(migration);legacy.pragma('user_version=1');
    legacy.prepare('INSERT INTO migrations VALUES(1,?)').run(new Date().toISOString());legacy.prepare('INSERT INTO employees VALUES(7,?,?,?,?)').run('OLD','Legacy Example','Cook','North');legacy.close();
    const db=(await openDb(file)).raw;try{const record=new Personnel(new Foundation(db)).profile(7);
      expect(record.row).toMatchObject({employeeNo:'OLD',fullName:'Legacy Example',position:'Cook',site:'North',status:'Unconfirmed',commencement:''});
      expect(readdirSync(home).some(name=>name.startsWith('legacy.before-v2'))).toBe(true);expect(db.pragma('user_version',{simple:true})).toBe(6);
    }finally{db.close();}
  });
  it('allocates configurable numbers, rejects duplicate numbers and identification across archived records',()=>{
    store.numbering({prefix:'DEMO-',width:3,next:4});const input=fixture();input.personal.identityType='Omang';input.personal.identityNumber='000000001';
    const id=store.create(input);expect(store.row(id).employeeNo).toBe('DEMO-004');
    store.archive(id,true,'Duplicate detection test');expect(()=>store.create(input)).toThrow('Identification');
    expect(()=>store.create(fixture('demo-004'))).toThrow('number');expect(store.search(model.query.parse({})).total).toBe(0);
    store.archive(id,false,'Restore');store.personal(id,{...input.personal,surname:'Updated'});expect(store.row(id).fullName).toBe('Fictional Updated');
    expect(model.personal.safeParse({...input.personal,identityNumber:'broken'}).success).toBe(false);
  });
  it('filters, sorts and paginates limited register projections',()=>{
    for(let index=0;index<13;index++)store.create(fixture('EMP-'+String(index).padStart(2,'0')));
    const result=store.search(model.query.parse({search:'emp-',sort:'employeeNo',size:10,page:1}));
    expect(result.total).toBe(13);expect(result.rows[0].employeeNo).toBe('EMP-10');expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).not.toHaveProperty('identityNumber');
  });
  it('retains assignments, contracts and status independently from archival',()=>{
    store.saveMaster({kind:'site',name:'Demo site',active:true});const site=store.masters().units[0].id;
    const employee=store.create(fixture());
    store.lifecycle(model.lifecycle.parse({employee,action:'Work-site transfer',assignment:{site},effective:'2024-02-01',reason:'Roster'}));
    store.lifecycle(model.lifecycle.parse({employee,action:'Contract renewal',contract:{type:'Fixed',start:'2024-03-01',expiry:'2025-01-01'},effective:'2024-03-01',reason:'Renewal'}));
    store.saveMaster({id:site,kind:'site',name:'Demo site',active:false});
    store.lifecycle(model.lifecycle.parse({employee,action:'Resignation',effective:'2024-06-01',reason:'Fictional reason'}));expect(store.row(employee).status).toBe('Resigned');
    expect(()=>store.lifecycle(model.lifecycle.parse({employee,action:'Promotion',effective:'2024-07-01',reason:'Invalid'}))).toThrow();
    store.archive(employee,true,'Archive');store.archive(employee,false,'Restore');expect(store.row(employee).status).toBe('Resigned');
    store.lifecycle(model.lifecycle.parse({employee,action:'Re-employment',effective:'2024-08-01',reason:'New engagement'}));
    const result=store.profile(employee);expect(result.row.commencement).toBe('2024-01-01');expect(result.contracts).toHaveLength(1);expect(result.assignments).toHaveLength(5);
  });
  it('resolves historical and future rates and rolls back an overlapping period',()=>{
    const id=store.create(fixture());const rate=model.pay.parse({start:'2024-01-01',basic:10001,currency:'BWP',reason:'Initial',allowances:[{name:'Transport',amount:250}]});
    store.compensation(id,rate);store.compensation(id,{...rate,start:'2035-01-01',basic:12000});
    expect(store.asOf(id,'2034-12-31')?.total).toBe(10251);expect(store.asOf(id,'2035-01-01')?.basic).toBe(12000);
    expect(()=>store.compensation(id,{...rate,start:'2025-01-01',end:'2036-01-01'})).toThrow();
    expect(store.asOf(id,'2023-01-01')).toBeNull();
    const audit=JSON.stringify(raw.prepare('SELECT * FROM audit').all());expect(audit).not.toContain('10001');expect(audit).not.toContain('Transport');
  });
});
describe('controlled file exchange',()=>{
  it.each([1,2,3,4,5])('restores a verified v%i backup into v4 without inventing employee dates',async version=>{
    const folder=mkdtempSync(join(tmpdir(),'baroju-v1-export-'));
    const legacy=new Database(join(home,'v1-source'));
    const account={name:'Example Admin',username:'example',password:'Fictional upgrade secret'};
    try{
      legacy.exec(migration);legacy.prepare('INSERT INTO migrations VALUES(1,?)').run(new Date().toISOString());legacy.pragma('user_version=1');
      legacy.prepare('INSERT INTO employees VALUES(10,?,?,?,?)').run('TEST-V1','Example Legacy','Test position','Test site');
      if(version>=2){legacy.exec(personnelMigration);legacy.prepare('INSERT INTO migrations VALUES(2,?)').run(new Date().toISOString());legacy.pragma('user_version=2');}
      if(version>=3){legacy.exec(leaveMigration);legacy.prepare('INSERT INTO migrations VALUES(3,?)').run(new Date().toISOString());legacy.pragma('user_version=3');}
      if(version>=4){migrateDocuments(legacy);legacy.prepare('INSERT INTO migrations VALUES(4,?)').run(new Date().toISOString());legacy.pragma('user_version=4');}
      if(version===5){migrateCorrections(legacy);legacy.prepare('INSERT INTO migrations VALUES(5,?)').run(new Date().toISOString());legacy.pragma('user_version=5');}
      const old=new Foundation(legacy);await old.provision(account);old.acknowledge();await old.signIn(account.username,account.password);
      await new Vault(home,old).create(folder,account.password);
      await store.auth.provision(account);store.auth.acknowledge();await store.auth.signIn(account.username,account.password);
      await new Vault(home,store.auth).restore(join(folder,readdirSync(folder)[0]),account.password,account.password);
      expect(store.row(10)).toMatchObject({employeeNo:'TEST-V1',status:'Unconfirmed',commencement:'',site:'Test site'});
      expect(store.auth.state()).toBe('login');
    }finally{legacy.close();rmSync(folder,{recursive:true,force:true});}
  },30000);
  it('rejects mismatched file types and preserves document bytes across failed and successful restore',async()=>{
    const admin={name:'Test Admin',username:'test',password:'Fictional test passphrase'};
    await store.auth.provision(admin);store.auth.acknowledge();await store.auth.signIn(admin.username,admin.password);
    const id=store.create(fixture()),meta=model.documentMeta.parse({employee:id,title:'Agreement',category:'Employment contract'});
    const path=join(home,'fixture.pdf');writeFileSync(path,'MZ invalid');expect(()=>attach(store,meta,path)).toThrow();expect(store.profile(id).documents).toHaveLength(0);
    writeFileSync(path,'%PDF-1.4\nFictional\n%%EOF');attach(store,meta,path);const doc=store.profile(id).documents[0];expect(documentBytes(store,Number(doc.id))).toEqual(readFileSync(path));
    raw.exec("CREATE TEMP TRIGGER simulate_disk_failure BEFORE INSERT ON employee_files BEGIN SELECT RAISE(ABORT,'simulated'); END");
    expect(()=>attach(store,meta,path)).toThrow();raw.exec('DROP TRIGGER simulate_disk_failure');expect(store.profile(id).documents).toHaveLength(1);
    const folder=mkdtempSync(join(tmpdir(),'baroju-test-export-'));
    try{const corrections=new EmploymentCorrections(store);const input=model.correction.parse({kind:'employee',employee:id,employeeNo:'FICTIONAL-REVISED',commencement:'2024-01-01',reason:'Correct number'});corrections.commit({input,token:corrections.preview(input).token,confirmed:true,password:admin.password,reconciliation:''});
      const vault=new Vault(home,store.auth);await vault.create(folder,admin.password);const backup=join(folder,readdirSync(folder)[0]);
      attach(store,meta,path);await expect(vault.restore(backup,'wrong',admin.password)).rejects.toThrow();expect(store.profile(id).documents).toHaveLength(2);
      await vault.restore(backup,admin.password,admin.password);expect(store.profile(id).corrections).toHaveLength(1);expect(store.row(id).employeeNo).toBe('FICTIONAL-REVISED');expect(store.profile(id).documents).toHaveLength(1);expect(documentBytes(store,Number(doc.id))).toEqual(readFileSync(path));
    }finally{rmSync(folder,{recursive:true,force:true});}
  },30000);
  it('refuses managed export targets and non-files',()=>{
    expect(()=>readSelected(home,1000)).toThrow();expect(()=>writeSelected(join(home,'leak.csv'),Buffer.from('demo'),'.csv',[home])).toThrow();
  });
  it('round-trips Excel, maps columns and rejects duplicate rows without writing',async()=>{
    const rows=[['Number','Surname','Given','Start'],['F-1','Example','Fictional','2024-01-01']];
    const path=join(home,'test.xlsx');writeFileSync(path,await workbook(rows));expect(await readRows(path)).toEqual(rows);
    const mapping={employeeNo:0,surname:1,firstName:2,commencement:3};expect(validateRows(store,rows,mapping).records).toHaveLength(1);
    expect(validateRows(store,[...rows,rows[1]],mapping).errors[0].row).toBe(3);
    raw.exec("CREATE TEMP TRIGGER simulate_import_failure BEFORE INSERT ON employees WHEN NEW.employee_no='F-2' BEGIN SELECT RAISE(ABORT,'simulated'); END");
    expect(()=>commitRows(store,[...rows,['F-2','Second','Fictional','2024-01-02']],mapping)).toThrow();
    expect(raw.prepare('SELECT count(*) FROM audit').pluck().get()).toBe(0);
    expect(store.dashboard().total).toBe(0);expect(csvRows('name,site\r\n"Demo, Example",North')).toHaveLength(2);
  });
  it('requires explicit sensitive export selection and neutralizes formula prefixes',()=>{
    const input=model.sheetExport.parse({query:{},columns:['identityNumber'],confirmed:true,sensitive:false});
    expect(()=>exportRows(store,input)).toThrow();expect(()=>exportRows(store,{...input,sensitive:true,confirmed:false})).toThrow();
    expect(safeCell(' =1+1')).toBe("' =1+1");expect(safeCell('normal')).toBe('normal');
  });
  it('rejects formula workbooks before returning preview rows',async()=>{
    const path=join(home,'formula.xlsx');
    const bytes=await writeXlsx([[{type:String,value:'Amount'}],[{type:'Formula',value:'1+1'}]]).toBuffer();
    writeFileSync(path,bytes);await expect(readRows(path)).rejects.toThrow('unsupported content');
  });
});
