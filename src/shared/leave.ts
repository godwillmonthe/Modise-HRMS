import {z} from 'zod';
export const DAY=1000000;
export const id=z.number().int().positive();
export const date=z.iso.date().refine(value=>value>='1900-01-01'&&value<'2200-01-01','Use a date between 1900 and 2199');
const optionalDate=z.union([date,z.literal('')]).default('');
const label=z.string().trim().min(1).max(150);
const note=z.string().trim().max(1000);
const units=z.number().int().min(0).max(10000*DAY);
const optionalId=id.nullable().default(null);
const range={start:date,end:optionalDate};
const validRange=(value:{start:string;end:string})=>!value.end||value.end>=value.start;
export const typeRules=z.strictObject({description:note,paid:z.boolean(),tracked:z.boolean(),accrues:z.boolean(),approval:z.boolean(),document:z.boolean(),minimum:units,maximum:units,half:z.boolean(),negative:z.boolean(),carry:z.boolean()}).refine(value=>value.maximum>=value.minimum);
export const typeInput=z.strictObject({id:id.optional(),name:label,active:z.boolean(),settings:typeRules});
export const rules=z.strictObject({method:z.enum(['Manual','Monthly','Annual']),annual:units,cycle:z.enum(['Calendar year','Anniversary']),timing:z.enum(['Period start','Period end','Following day']),prorate:z.boolean(),rounding:z.enum(['Nearest','Down','Up']),increment:z.union([z.literal(1),z.literal(1000),z.literal(10000),z.literal(500000),z.literal(1000000)]),carryLimit:units.nullable(),expiryDays:z.number().int().min(1).max(365).nullable(),cap:units.nullable(),statuses:z.array(z.enum(['Active','Probation'])).min(1).max(2),contract:note,excludeUnpaid:z.boolean(),holidays:z.enum(['Count rostered holidays','Exclude verified holidays'])}).refine(value=>value.method==='Manual'||value.timing!=='Period start'||(!value.prorate&&!value.excludeUnpaid),'Advance grants require full periods without unpaid-absence proration');
export const policy=z.strictObject({type:id,name:label,...range,confirmed:z.boolean(),rules}).refine(validRange);
export const assignment=z.strictObject({version:id,employee:optionalId,department:optionalId,site:optionalId,...range}).refine(v=>validRange(v)&&[v.employee,v.department,v.site].filter(Boolean).length===1);
export const roster=z.strictObject({schedule:id,employee:optionalId,site:optionalId,...range}).refine(v=>validRange(v)&&Boolean(v.employee)!==Boolean(v.site));
export const calendar=z.strictObject({site:optionalId,year:z.number().int().min(1900).max(2199),confirmed:z.boolean(),source:label});
export const holiday=z.strictObject({calendar:id,date,observed:optionalDate,name:label});
export const request=z.strictObject({employee:id,type:id,start:date,end:date,part:z.enum(['Full','AM','PM']),reason:note.default(''),notes:note.default(''),requested:date,document:optionalId}).refine(v=>v.end>=v.start&&(v.part==='Full'||v.start===v.end));
export const decision=z.strictObject({request:id,action:z.enum(['Submit','Approve','Reject','Cancel']),reason:note,officer:note,preview:z.string().max(128).default('')});
export const posting=z.strictObject({employee:id,type:id,effective:date,kind:z.enum(['Opening','Manual allocation','Adjustment','Encashment']),units:z.number().int().min(-10000*DAY).max(10000*DAY),reason:label});
export const filter=z.strictObject({employee:optionalId,department:optionalId,position:optionalId,site:optionalId,type:optionalId,status:z.enum(['','Draft','Pending','Approved','Rejected','Cancelled']).default(''),from:optionalDate,to:optionalDate,search:note.default(''),page:z.number().int().min(0).max(100000).default(0),descending:z.boolean().default(true)}).refine(v=>!v.from||!v.to||v.from<=v.to);
export const reportKind=z.enum(['Requests','Balances','Transactions','Usage','Departments','Sites']);
export const operations={
 confirmPolicy:id,endPolicy:z.strictObject({id,end:date}),endRoster:z.strictObject({id,end:date}),config:z.null(),saveType:typeInput,policy,previewAssignment:assignment,assign:assignment,
 endAssignment:z.strictObject({id,end:date}),schedule:z.strictObject({name:label,anchor:date,pattern:z.string().regex(/^[01]{1,120}$/).refine(v=>v.includes('1'))}),roster,
 exception:z.strictObject({employee:id,date,working:z.boolean(),reason:label}),calendar,holiday,
 previewRequest:request,create:z.strictObject({input:request,status:z.enum(['Draft','Pending'])}),detail:id,decision,
 post:posting,balance:z.strictObject({employee:id,type:id,date}),profile:id,register:filter,calendarView:filter,metrics:z.null(),
 report:z.strictObject({kind:reportKind,filter}),export:z.strictObject({kind:reportKind,filter,confirmed:z.literal(true)}),
 process:z.strictObject({through:date,preview:z.boolean()}),
 previewImport:z.strictObject({kind:z.enum(['Opening','Holiday']),calendar:optionalId}),commitImport:z.uuid(),cancelImport:z.uuid()
};
export type TypeRules=z.output<typeof typeRules>;
export type Rules=z.output<typeof rules>;
export type RequestInput=z.output<typeof request>;
export type Filter=z.input<typeof filter>;
export type Row=Record<string,string|number|null>;
export type Result={rows:Row[];message?:string;token?:string;id?:number;total?:number};
export type LeaveAPI={[K in keyof typeof operations]:(input:z.input<(typeof operations)[K]>)=>Promise<Result>};
export function decimalUnits(text:string){
 if(!/^-?\d{1,5}(\.\d{1,6})?$/.test(text.trim()))throw new Error('Enter days with at most six decimal places.');
 const [whole,fraction='']=text.trim().replace('-','').split('.');
 return (Number(whole)*DAY+Number(fraction.padEnd(6,'0')))*(text.trim().startsWith('-')?-1:1);
}
export const days=(value:number)=>String(value/DAY);
