import {z} from 'zod';
const text=z.string().trim().max(150);
const required=text.min(1);
const date=z.iso.date();
const optionalDate=z.union([date,z.literal('')]).default('');
export const id=z.number().int().positive();
const ref=id.nullable().default(null);
export const kinds=['department','position','site'] as const;
export const statuses=['Active','Probation','Resigned','Terminated','Retired','Unconfirmed'] as const;
export const actions=['Initial employment','Probation confirmation','Contract renewal','Promotion','Department transfer','Work-site transfer','Position change','Resignation','Termination','Retirement','Re-employment'] as const;
export const categories=['Employment contract','Identity','Qualification','Certificate','Medical fitness','Other'] as const;
export const identityTypes=['','Omang','Passport','Foreign national ID','Other identification'] as const;
export const personal=z.strictObject({
  firstName:required,middleNames:text.default(''),surname:required,preferredName:text.default(''),dob:optionalDate,nationality:text.default(''),
  identityType:z.enum(identityTypes).default(''),identityNumber:z.string().min(0).max(80).default(''),phone:text.max(60).default(''),
  email:z.union([z.email().max(254),z.literal('')]).default(''),address:z.string().trim().max(500).default('')
}).refine(value=>value.identityType==='Omang'?/^\d{9}$/.test(value.identityNumber):value.identityType?!!value.identityNumber.trim()&&!/[\x00-\x1f\x7f]/.test(value.identityNumber):!value.identityNumber,'Check identification type and number');
export const assignment=z.strictObject({department:ref,position:ref,site:ref,manager:ref});
export const contract=z.strictObject({type:required,start:date,expiry:optionalDate,probation:optionalDate})
  .refine(value=>(!value.expiry||value.expiry>=value.start)&&(!value.probation||(value.probation>=value.start&&(!value.expiry||value.probation<=value.expiry))),'Check contract dates');
const minor=z.number().int().min(0).max(999999999999);
export const pay=z.strictObject({start:date,end:optionalDate,basic:minor,currency:z.string().regex(/^[A-Z]{3}$/),reason:required,
  allowances:z.array(z.strictObject({name:required,amount:minor})).max(32).default([])})
  .refine(value=>!value.end||value.end>=value.start,'End precedes start');
export const contact=z.strictObject({name:required,relationship:required,phone:required,alternative:text.default('')});
export const registration=z.strictObject({employeeNo:text.max(40).default(''),personal,commencement:date,assignmentDate:optionalDate,assignment,
  status:z.enum(['Active','Probation']).default('Active'),contract:contract.optional(),pay:pay.optional(),contact:contact.optional()});
export const lifecycle=z.strictObject({employee:id,action:z.enum(actions),effective:date,reason:required,
  assignment:assignment.optional(),contract:contract.optional()});
export const query=z.strictObject({search:text.default(''),department:ref,position:ref,site:ref,status:z.enum(statuses).optional(),
  archived:z.boolean().default(false),activity:z.enum(['active','inactive']).optional(),due:z.enum(['contract','probation','document']).optional(),
  sort:z.enum(['employeeNo','fullName','commencement','expiry']).default('fullName'),descending:z.boolean().default(false),
  page:z.number().int().min(0).max(100000).default(0),size:z.union([z.literal(10),z.literal(25),z.literal(50),z.literal(100)]).default(25)});
export const sequence=z.strictObject({prefix:text.max(12).regex(/^[A-Za-z0-9-]*$/),width:z.number().int().min(1).max(10),next:id.max(999999999)});
export const master=z.strictObject({id:id.optional(),kind:z.enum(kinds),name:required,active:z.boolean().default(true)});
export const documentMeta=z.strictObject({employee:id,title:required,category:z.enum(categories),issued:optionalDate,expiry:optionalDate})
  .refine(value=>!value.issued||!value.expiry||value.expiry>=value.issued);
export const columns=['employeeNo','fullName','department','position','site','status','commencement','expiry','identityType','identityNumber','basic','currency'] as const;
export const sheetExport=z.strictObject({query,columns:z.array(z.enum(columns)).min(1).max(columns.length),confirmed:z.boolean(),sensitive:z.boolean()});
export const mappingFields=['employeeNo','firstName','middleNames','surname','commencement','department','position','site','identityType','identityNumber'] as const;
export const mapping=z.partialRecord(z.enum(mappingFields),z.number().int().min(0).max(31));
export const correction=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('assignment'),employee:id,record:id,value:assignment,reason:required}),
 z.strictObject({kind:z.literal('contract'),employee:id,record:id.nullable(),value:contract,reason:required}),
 z.strictObject({kind:z.literal('employee'),employee:id,employeeNo:required.max(40),commencement:date,reason:required})]);
export type Correction=z.output<typeof correction>;
export type CorrectionReview={changes:{field:string;before:string;after:string}[];dependencies:string[];token:string};
export const requests={
  register:registration,search:query,profile:id,masters:z.null(),saveMaster:master,numbering:sequence,
  personal:z.strictObject({employee:id,value:personal}),contact:z.strictObject({employee:id,value:contact}),
  previewCorrection:correction,correct:z.strictObject({input:correction,token:z.string().length(64),confirmed:z.literal(true),password:z.string().min(1).max(1024),reconciliation:z.string().trim().max(500)}),
  archive:z.strictObject({employee:id,archived:z.boolean(),reason:required}),lifecycle,
  compensation:z.strictObject({employee:id,value:pay}),asOf:z.strictObject({employee:id,date}),
  dashboard:z.null(),attach:documentMeta,exportDocument:z.strictObject({id,current:z.string().max(1024).default('')}),
  archiveDocument:id,template:z.null(),openSheet:z.null(),preview:z.strictObject({token:z.uuid(),mapping}),
  commit:z.uuid(),cancel:z.uuid(),exportSheet:sheetExport
};
export type Query=z.input<typeof query>;
export type Register=z.output<typeof registration>;
export type Row={id:number;employeeNo:string;fullName:string;department:string;position:string;site:string;status:string;commencement:string;expiry:string;expiryFlag:string;probation:string;archived:number;departmentId:number|null;positionId:number|null;siteId:number|null;manager:number|null;managerName?:string};
export type Unit={id:number;kind:typeof kinds[number];name:string;active:number};
export type DataRow=Record<string,string|number|null>;
export type Profile={row:Row;personal:z.output<typeof personal>|null;contact:z.output<typeof contact>|null;contracts:DataRow[];assignments:DataRow[];corrections:DataRow[];events:DataRow[];rates:DataRow[];documents:DataRow[]};
export type Amount=z.output<typeof pay>&{total:number};
export type Metrics={total:number;active:number;inactive:number;contract:number;probation:number;document:number;groups:{kind:string;id:number;name:string;count:number}[]};
export type Preview={errors:{row:number;message:string}[];count:number;sample:string[][]};
type Outputs={previewCorrection:CorrectionReview;register:number;search:{rows:Row[];total:number};profile:Profile;masters:{units:Unit[];sequence:z.output<typeof sequence>};saveMaster:void;numbering:void;personal:void;contact:void;archive:void;lifecycle:void;compensation:void;asOf:Amount|null;dashboard:Metrics;attach:boolean;exportDocument:boolean;archiveDocument:void;template:boolean;openSheet:{token:string;headers:string[]}|null;preview:Preview;commit:number;cancel:void;exportSheet:number};
export type PersonnelAPI={[K in keyof typeof requests]:(input:z.input<(typeof requests)[K]>)=>Promise<K extends keyof Outputs?Outputs[K]:void>};
