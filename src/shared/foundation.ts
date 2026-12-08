import { z } from 'zod';

const name = z.string().trim().min(1).max(150);
const username = z.string().trim().regex(/^[a-zA-Z0-9_.-]{1,80}$/).transform(value => value.toLowerCase());
const secret = z.string().min(1).max(1024);
const password = secret.min(12);
export const credentials = z.strictObject({ username, password: secret });
export const setup = z.strictObject({ name, username, password, confirmation: password }).refine(value => value.password === value.confirmation);
export const change = z.strictObject({ current: secret, password, confirmation: password }).refine(value => value.password === value.confirmation);
export const recovery = z.strictObject({ username, code: z.string().trim().max(100), password, confirmation: password }).refine(value => value.password === value.confirmation);
export const preferences = z.strictObject({
  company: name, administrator: name, currency: z.string().regex(/^[A-Z]{3}$/),
  timeZone: z.string().max(80).refine(zone => { try { new Intl.DateTimeFormat('en', {timeZone:zone}); return true; } catch { return false; } }),
  dateFormat: z.enum(['en-GB','en-US','en-CA']), appearance: z.enum(['light','dark']),
  timeout: z.number().int().min(1).max(120), backupDays: z.number().int().min(0).max(90),
  retention: z.number().int().min(1).max(60)
});
export const filters = z.strictObject({ search:z.string().max(100), from:z.union([z.literal(''),z.iso.date()]), to:z.union([z.literal(''),z.iso.date()]), outcome:z.enum(['','success','failure']), page:z.number().int().min(0).max(100000) });
export const backupInput = z.strictObject({ passphrase:password, scheduled:z.boolean().optional() });
export const restoreInput = z.strictObject({ passphrase:secret, current:secret });
export type Settings = z.infer<typeof preferences>;
export type AuditRow = {id:number;stamp:string;actor:number|null;action:string;entity:string;target:number|null;outcome:string};
export type State = 'setup'|'login'|'codes'|'locked'|'active';
export interface FoundationBridge {
  state():Promise<State>; setup(input:z.input<typeof setup>):Promise<string[]>;
  login(input:z.input<typeof credentials>):Promise<string[]|null>; acknowledge():Promise<void>;
  logout():Promise<void>; lock():Promise<void>; unlock(password:string):Promise<void>;
  recover(input:z.input<typeof recovery>):Promise<void>; change(input:z.input<typeof change>):Promise<void>;
  settings():Promise<Settings>; saveSettings(input:Settings):Promise<void>;
  audit(input:z.input<typeof filters>):Promise<AuditRow[]>;
  backup(input:z.input<typeof backupInput>):Promise<boolean>; restore(input:z.input<typeof restoreInput>):Promise<boolean>;
  backupDue():Promise<boolean>; onState(listener:()=>void):()=>void;
}
