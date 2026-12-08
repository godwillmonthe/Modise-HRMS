import type Database from 'better-sqlite3';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { preferences, type Settings, type AuditRow, type State } from '../shared/foundation';
import {repositories} from './repository';

export function derive(secret:string, salt:Buffer):Promise<Buffer> {
  return new Promise((resolve,reject) => scrypt(secret,salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024},
    (error,key) => error ? reject(error) : resolve(key)));
}
export async function hashPassword(password:string) {
  const salt=randomBytes(16);
  return salt.toString('hex')+'.'+(await derive(password,salt)).toString('hex');
}
export async function matches(password:string, encoded:string) {
  if (!/^[0-9a-f]{32}\.[0-9a-f]{64}$/.test(encoded)) return false;
  const [salt,hash]=encoded.split('.');
  return timingSafeEqual(await derive(password,Buffer.from(salt,'hex')),Buffer.from(hash,'hex'));
}
const digest=(code:string)=>createHash('sha256').update(code).digest('hex');
export class Foundation {
  private readonly repo:ReturnType<typeof repositories>;
  private session:State;
  private lastActivity=0;
  private epoch=0;
  private working=false;
  constructor(readonly raw:Database.Database, private readonly notify:()=>void=()=>{}, private readonly now=Date.now) {
    this.repo=repositories(raw);
    this.session=this.user()?'login':'setup';
  }
  private user(){return this.repo.administrator();}
  log(action:string,entity:string,outcome='success',target:number|null=null,actor:number|null=this.session==='active'?1:null){
    this.repo.append({stamp:new Date(this.now()).toISOString(),actor,action,entity,target,outcome});
  }
  settings():Settings {
    const row=this.repo.preferences();
    return row?preferences.parse(JSON.parse(row.value)):{company:'Baroju Investments (Pty) Ltd',administrator:this.user()?.name??'Administrator',currency:'BWP',timeZone:'Africa/Gaborone',dateFormat:'en-GB',appearance:'light',timeout:15,backupDays:1,retention:7};
  }
  save(value:Settings){this.raw.transaction(()=>{
    this.repo.savePreferences(JSON.stringify(preferences.parse(value)));
    this.log('settings.change','settings');
  })();}
  private transition(state:State){this.epoch++;this.session=state;this.lastActivity=this.now();this.notify();}
  state(){if(this.session==='active' && this.now()-this.lastActivity>=this.settings().timeout*60000)this.lock();return this.session;}
  active(){if(this.state()!=='active')throw new Error('Sign in required');return this.epoch;}
  same(epoch:number){if(this.active()!==epoch)throw new Error('Session changed');}
  activity(){if(this.state()==='active')this.lastActivity=this.now();}
  lock(){this.epoch++;if(this.session==='active'||this.session==='codes'){this.log('session.lock','user','success',1,1);this.transition(this.session==='codes'?'login':'locked');}}
  logout(){this.log('session.logout','user');this.transition('login');}
  invalidate(){this.transition('login');}
  private async exclusive<T>(work:(epoch:number)=>Promise<T>){
    if(this.working)throw new Error('Please retry');
    this.working=true;
    try{return await work(this.epoch);}finally{this.working=false;}
  }
  private unchanged(epoch:number){if(epoch!==this.epoch)throw new Error('Session changed');}
  private codes(){
    const codes=Array.from({length:8},()=>randomBytes(16).toString('hex'));
    this.raw.prepare('DELETE FROM recovery').run();
    const add=this.raw.prepare('INSERT INTO recovery VALUES(?,1)');
    for(const code of codes)add.run(digest(code));
    return codes;
  }
  provision(input:{name:string;username:string;password:string}){
    return this.exclusive(async epoch=>{
      if(this.user())throw new Error('Already provisioned');
      const password=await hashPassword(input.password);
      this.unchanged(epoch);
      const codes=this.raw.transaction(()=>{
        this.raw.prepare('INSERT INTO users(id,name,username,password) VALUES(1,?,?,?)').run(input.name,input.username,password);
        this.log('admin.provision','user','success',1,1);
        return this.codes();
      })();
      this.transition('codes');return codes;
    });
  }
  acknowledge(){
    if(this.session!=='codes')throw new Error('Sign in required');
    this.raw.prepare('UPDATE users SET acknowledged=1 WHERE id=1').run();
    this.transition('login');
  }
  private throttle(){const row=this.raw.prepare('SELECT until_ms FROM throttle').get() as {until_ms:number}|undefined;
    if(row && row.until_ms>this.now())throw new Error('Authentication failed');}
  private failed(action:string):never{
    this.raw.transaction(()=>{
      const row=this.raw.prepare('SELECT failures FROM throttle').get() as {failures:number}|undefined;
      const failures=Math.min(20,(row?.failures??0)+1);
      this.raw.prepare('INSERT OR REPLACE INTO throttle VALUES(1,?,?)').run(failures,this.now()+Math.min(300000,1000*2**(failures-1)));
      this.log(action,'user','failure',null,null);
    })();throw new Error('Authentication failed');
  }
  private async verify(current:string,epoch:number,action:string,username?:string){
    this.throttle();const user=this.user();
    const valid=await matches(current,user?.password??'');
    this.unchanged(epoch);
    if(!user||!valid||(username!==undefined && user.username!==username))return this.failed(action);
    this.raw.prepare('DELETE FROM throttle').run();return user;
  }
  signIn(username:string|undefined,password:string){
    return this.exclusive(async epoch=>{
      if(this.session!==(username===undefined?'locked':'login'))throw new Error('Authentication failed');
      const user=await this.verify(password,epoch,'login',username);
      this.log(username===undefined?'session.unlock':'login','user','success',1,1);
      if(!user.acknowledged){const codes=this.raw.transaction(()=>this.codes())();this.transition('codes');return codes;}
      this.transition('active');return null;
    });
  }
  reauthenticate(current:string){
    const epoch=this.active();
    return this.exclusive(async()=>{await this.verify(current,epoch,'reauthenticate');this.same(epoch);});
  }
  change(current:string,password:string){
    const epoch=this.active();
    return this.exclusive(async()=>{
      await this.verify(current,epoch,'password.change');
      const hash=await hashPassword(password);this.same(epoch);
      this.raw.transaction(()=>{this.raw.prepare('UPDATE users SET password=? WHERE id=1').run(hash);this.log('password.change','user');})();
      this.transition('login');
    });
  }
  recover(username:string,code:string,password:string){
    return this.exclusive(async epoch=>{
      if(!['locked','login'].includes(this.session))throw new Error('Authentication failed');
      this.throttle();
      const hash=digest(code);
      if(this.user()?.username!==username||!this.raw.prepare('SELECT 1 FROM recovery WHERE hash=?').get(hash))return this.failed('password.recover');
      const encoded=await hashPassword(password);this.unchanged(epoch);
      this.raw.transaction(()=>{
        if(!this.raw.prepare('DELETE FROM recovery WHERE hash=?').run(hash).changes)throw new Error('Authentication failed');
        this.raw.prepare('UPDATE users SET password=? WHERE id=1').run(encoded);
        this.raw.prepare('DELETE FROM throttle').run();this.log('password.recover','user','success',1,1);
      })();this.transition('login');
    });
  }
  audit(search:string,from:string,to:string,outcome:string,page:number){
    return this.raw.prepare(`SELECT id,stamp,actor,action,entity,target,outcome FROM audit WHERE instr(action,?)>0 AND (?='' OR outcome=?) AND (?='' OR substr(stamp,1,10)>=?) AND (?='' OR substr(stamp,1,10)<=?) ORDER BY id DESC LIMIT 25 OFFSET ?`)
      .all(search,outcome,outcome,from,from,to,to,page*25) as AuditRow[];
  }
}
