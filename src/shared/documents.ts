import { z } from 'zod';

export const labels = {
  EC: 'Employment confirmation',
  SC: 'Salary confirmation',
  LA: 'Leave approval',
  CS: 'Certificate of service',
  CR: 'Contract renewal',
  SA: 'Salary adjustment',
  PC: 'Probation confirmation',
  GC: 'General HR correspondence',
} as const;
export const codes = ['EC', 'SC', 'LA', 'CS', 'CR', 'SA', 'PC', 'GC'] as const;
export type Code = (typeof codes)[number];
const kind = z.enum(codes),
  id = z.number().int().positive(),
  name = z.string().trim().min(1).max(180),
  date = z.iso.date(),
  password = z.string().min(1).max(1024);
const optionalDate = z.union([date, z.literal('')]);
export const required: Record<Code, string[]> = {
  EC: ['fullName', 'commencement', 'position'],
  SC: ['fullName', 'basicSalary'],
  LA: ['fullName', 'leaveType', 'leaveStart', 'leaveEnd', 'leaveDays'],
  CS: ['fullName', 'commencement', 'position'],
  CR: ['fullName', 'contractStart', 'contractType'],
  SA: ['fullName', 'basicSalary', 'payStart'],
  PC: ['fullName', 'confirmationDate'],
  GC: ['fullName'],
};
export const available = (code: Code) => [
  ...new Set([
    'fullName',
    'employeeNumber',
    'position',
    'department',
    'site',
    'commencement',
    'status',
    'contractType',
    'contractStart',
    'contractEnd',
    'referenceDate',
    ...required[code],
    ...(['SC', 'SA'].includes(code)
      ? ['basicSalary', 'fixedRemuneration', 'payStart']
      : []),
    ...(['EC','SC'].includes(code)?['identityType','identityNumber','contractExpirySentence']:[]),
    ...(code === 'CS' ? ['endDate'] : []),
  ]),
];
export const examples: Record<Code, string> = {
  EC: 'The personnel record for {{fullName}} shows employment commencing on {{commencement}}. The recorded position as of {{referenceDate}} is {{position}}.',
  SC: 'The basic salary recorded for {{fullName}} as of {{referenceDate}} is {{basicSalary}}.',
  LA: 'The leave register records approved {{leaveType}} for {{fullName}} from {{leaveStart}} to {{leaveEnd}}, comprising {{leaveDays}} counted days.',
  CS: 'The service record for {{fullName}} shows a commencement date of {{commencement}} and the position of {{position}} as of {{referenceDate}}.',
  CR: 'The renewal record for {{fullName}} lists a {{contractType}} contract starting on {{contractStart}}.',
  SA: 'The remuneration record for {{fullName}} shows a basic salary of {{basicSalary}} effective {{payStart}}.',
  PC: 'The personnel record for {{fullName}} records probation confirmation on {{confirmationDate}}.',
  GC: 'This correspondence concerns {{fullName}}.',
};
export const markRules=['Required','Optional','Forbidden'] as const;
const markRule=z.enum(markRules);
export type SignatureInfo={id:number;signer:number;version:number;active:number;hash:string;format:string;width:number;height:number;created:string;actor:number;method:string;evidence:string;confirmed:number};
export const version = z.strictObject({
  code: kind,
  name,
  description: z.string().trim().max(500),
  subject: name,
  body: z.string().trim().min(1).max(10000),
  effective: date,
  signatureRule:markRule.default('Forbidden'),stampRule:markRule.default('Optional'),
});
export const signer = z
  .strictObject({
    id: id.optional(),
    name,
    title: name,
    department: z.string().trim().max(120),
    start: date,
    end: optionalDate,
    types: z.array(kind).min(1).max(8),
    authorised: z.boolean(),
    active: z.boolean(),
    allowStamp: z.boolean(),
  })
  .refine((v) => !v.end || v.end >= v.start);
export const draft = z.strictObject({
  id: id.optional(),
  revision: z.number().int().min(1).optional(),
  employee: id,
  version: id,
  asOf: date,
  recipient: z.string().trim().min(1).max(1200),
  detail: z.string().trim().max(5000),
  leave: id.nullable(),
  replaces: id.nullable(),
});
const final = z.strictObject({
  draft: id,
  signer: id,
  stamp: id.nullable(),
  signature:id.nullable().optional(),
  officer: name,
});
export const ops = {
  catalog: z.null(),
  saveVersion: version.extend({ password }),
  templateState: z.strictObject({
    id,
    action: z.enum(['Approve', 'Archive']),
    password,
  }),
  saveSigner: z.strictObject({ value: signer, password }),
  enrollSignature:z.strictObject({signer:id,previous:id.nullable(),method:z.enum(['Upload','Draw','Scan']),image:z.string().min(1).max(2800000),confirmed:z.literal(true),evidence:name,password}),
  deactivateSignature:z.strictObject({id,password}),
  previewSignature:z.strictObject({id,password}),
  importStamp: z.strictObject({ name, password }),
  retireStamp: z.strictObject({ id, password }),
  sequence: z.strictObject({
    code: kind,
    year: z.number().int().min(1900).max(2199),
    next: z.number().int().min(1).max(99999999),
    prefix: z.string().regex(/^[A-Z0-9-]{1,10}(\/[A-Z0-9-]{1,10}){0,2}$/),
    confirm: z.literal(true),
    password,
  }),
  saveDraft: draft,
  deleteDraft: id,
  readDraft: id,
  list: z.strictObject({
    employee: id.optional(),
    search: z.string().trim().max(140),
    status: z.enum(['Draft', 'Issued', 'Voided', 'Superseded', 'All']),
    code: z.union([kind, z.literal('')]),
    page: z.number().int().min(0).max(99999),
  }),
  preview: id,
  review: final,
  cancelReview: z.strictObject({ token: z.string().length(64) }),
  reconcileAuthority: z.strictObject({
    inventory: z.string().regex(/^[a-f0-9]{64}$/), confirmed: z.literal(true),
    reference: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9 /_.-]+$/), password,
  }),
  issue: final.extend({
    token: z.string().length(64),
    confirmed: z.literal(true),
    password,
  }),
  void: z.strictObject({
    id,
    reason: z.string().trim().min(1).max(500),
    password,
  }),
  history: id,
  draftPage: z.strictObject({
    id,
    page: z.number().int().min(0).max(39),
    choice: final.optional(),
  }),
  archivePage: z.strictObject({ id, page: z.number().int().min(0).max(39) }),
  exportPDF: z.strictObject({ id, draft: z.boolean() }),
  print: id,
};
export type Input<K extends keyof typeof ops> = z.input<(typeof ops)[K]>;
export type Version = z.infer<typeof version> & {
  id: number;
  number: number;
  approved: number;
  archived: number;
};
export type Signer = z.infer<typeof signer> & { id: number };
export type Draft = z.infer<typeof draft> & { id: number; revision: number; sourceChanged?: number };
export type Paper = {
  reference: string;
  date: string;
  subject: string;
  body: string;
  recipient: string;
  name: string;
  title: string;
  draft: boolean;
  signatureSpace?:boolean;stampSpace?:boolean;
};
export type Item = {
  id: number;
  employee: number;
  name: string;
  code: Code;
  date: string;
  reference: string;
  status: string;
};
export type Result = {
  id?: number;
  versions?: Version[];
  signers?: Signer[];
  authorisation?:{name:string;officer:string;signature:number|null;stamp:number|null};
  signatures?:SignatureInfo[];
  stamps?: { id: number; name: string; hash: string; active: number }[];
  sequences?: { code: string; year: number; next: number; verified: number }[];
  prefix?: string;
  recovery?: boolean;
  authorityReview?: string;
  draft?: Draft;
  paper?: Paper;
  token?: string;
  items?: Item[];
  history?: { action: string; created: string; reason: string }[];
  total?: number;
  image?: string;
  pages?: number;
  message?: string;
};
export type API = {
  [K in keyof typeof ops]: (input: Input<K>) => Promise<Result>;
};
