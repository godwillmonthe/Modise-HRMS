import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import { openDb } from '../src/main/db';
import { documentsIPC } from '../src/main/document-ipc';
import { Documents } from '../src/main/documents';
import { Foundation, hashPassword } from '../src/main/foundation';
import { Personnel } from '../src/main/personnel';
import { registration } from '../src/shared/personnel';
import type { Result } from '../src/shared/documents';

const electron = vi.hoisted(() => ({
  handle: vi.fn(),
  print: vi.fn(),
  destroy: vi.fn(),
  spawn: vi.fn(),
  decode: vi.fn(),
}));
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  spawn: electron.spawn,
}));
vi.mock('electron', () => ({
  app: { getAppPath: () => '.' },
  ipcMain: { handle: electron.handle },
  nativeImage: { createFromBuffer: electron.decode },
  session: { fromPartition: () => ({
    setPermissionCheckHandler() {}, setPermissionRequestHandler() {},
    webRequest: { onBeforeRequest() {} },
  }) },
  BrowserWindow: class {
    private destroyed = false;
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; electron.destroy(); }
    async loadURL() {}
    webContents = { setWindowOpenHandler() {}, on() {}, printToPDF: electron.print };
  },
}));

const password = 'fictional-test-passphrase';
const png = readFileSync('tests/fixtures/fictional-stamp.png');
let encoded: string;
let documents: Documents;
let auth: Foundation;
let signer: number;
let mark: number;
let clear: () => void;
const trustedEvent = {} as IpcMainInvokeEvent;
beforeAll(async () => { encoded = await hashPassword(password); });
beforeEach(async () => {
  vi.resetAllMocks();
  const { raw } = await openDb(':memory:');
  raw.prepare('INSERT INTO users(id,name,username,password,acknowledged) VALUES(1,?,?,?,1)')
    .run('Test Admin', 'fixture', encoded);
  clear = () => {};
  auth = new Foundation(raw, () => clear());
  const people = new Personnel(auth);
  documents = new Documents(people, 'brand');
  clear = documentsIPC(people, () => { throw Error('Unexpected native dialog'); },
    event => { if (event !== trustedEvent) throw Error('Untrusted sender'); },
    () => false, [], Buffer.from('fictional brand'));
  await auth.signIn('fixture', password);
  signer = documents.saveSigner({ name: 'Test Officer', title: 'Officer', department: '',
    start: '2020-01-01', end: '', types: ['GC'], active: true, authorised: true, allowStamp: false }).id;
  mark = documents.enrollSignature({ signer, previous: null, method: 'Draw', image: png.toString('base64'),
    confirmed: true, evidence: 'Fictional consent', password }, png, 320, 120).id;
});
afterEach(() => { clear(); documents.raw.close(); });

function invoke(operation: string, payload: unknown, event = trustedEvent): Promise<unknown> {
  const binding = electron.handle.mock.calls.find(([channel]) => channel === 'docs:' + operation);
  if (!binding) throw Error('Missing IPC binding for ' + operation);
  return binding[1](event, payload);
}

async function reviewedLetter() {
  const employee = documents.people.create(registration.parse({
    employeeNo:'FIXTURE-42',personal:{firstName:'Example',surname:'Officer'},commencement:'2020-01-01',assignment:{}
  }));
  const {id:version} = documents.saveVersion({code:'GC',name:'Example',description:'',subject:'Test',
    body:'{{fullName}}',effective:'2020-01-01',signatureRule:'Required',stampRule:'Optional',password});
  documents.templateState(version,'Approve');
  const {id:draft} = documents.saveDraft({employee,version,recipient:'Example office',asOf:'2025-01-01',detail:'',replaces:null,leave:null});
  const choice = {draft,signer,signature:mark,stamp:null,officer:'Example authority'};
  const {token} = await invoke('review',choice) as Result;
  return {...choice,token,confirmed:true,password};
}

it('keeps a restored inventory pending on failed reconciliation reauthentication', async()=>{
  documents.run('UPDATE doc_config SET recovery=1');
  const inventory=documents.catalog().authorityReview;
  await expect(invoke('reconcileAuthority',{inventory,reference:'DEMO',confirmed:true,password:'incorrect'})).rejects.toThrow();
  expect(documents.catalog().authorityReview).toBe(inventory);
  expect(documents.all("SELECT id FROM audit WHERE action='document.authority.reconcile'")).toEqual([]);
});

it.each(['expiry','cancel','lock','logout'])('rejects a previously reviewed letter after %s',async action=>{
  const payload=await reviewedLetter();
  if(action==='cancel')await invoke('cancelReview',{token:payload.token});
  if(action==='lock'){auth.lock();await auth.signIn(undefined,password);}
  if(action==='logout'){auth.logout();await auth.signIn('fixture',password);}
  const clock=action==='expiry'?vi.spyOn(performance,'now').mockReturnValue(performance.now()+60000):undefined;
  try {
    await expect(invoke('issue',payload)).rejects.toThrow(/review/i);
    expect(documents.catalog().sequences).toEqual([]);
    expect(electron.print).not.toHaveBeenCalled();
  } finally {clock?.mockRestore();}
});

it.each(['cancel','lock','edit','concurrent issue'])('revalidates an in-flight issuance during %s',async action=>{
  const payload=await reviewedLetter();
  let finish!: (pdf:Buffer)=>void;
  electron.print.mockImplementation(()=>new Promise<Buffer>(resolve=>{finish=resolve;}));
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough()});
  electron.spawn.mockImplementation(()=>{
    queueMicrotask(()=>{child.stdout.write('{"pages":1,"images":["ZmFrZQ=="]}');child.emit('close',0);});
    return child;
  });
  const issuance=invoke('issue',payload);
  await vi.waitFor(()=>expect(electron.print).toHaveBeenCalledOnce(),{timeout:10000});
  if(action==='cancel')await invoke('cancelReview',{token:payload.token});
  if(action==='lock'){auth.lock();await auth.signIn(undefined,password);}
  if(action==='edit')documents.saveDraft({...documents.read(payload.draft),detail:'Revised wording'});
  if(action==='concurrent issue')await expect(invoke('issue',payload)).rejects.toThrow();
  finish(Buffer.from('%PDF-1.7 fictional'));
  if(action==='concurrent issue'){
    await expect(issuance).resolves.toHaveProperty('id');
    await expect(invoke('issue',payload)).rejects.toThrow();
    expect(documents.all('SELECT id FROM doc_issued')).toHaveLength(1);
    expect(documents.catalog().sequences![0].next).toBe(2);
  }else{
    await expect(issuance).rejects.toThrow();
    expect(documents.all('SELECT id FROM doc_issued')).toEqual([]);
    expect(documents.catalog().sequences).toEqual([]);
  }
});

it.each(['enrollment', 'replacement', 'deactivation', 'controlled preview', 'signed issuance'])(
  'requires current credentials before %s can access assets or modify records', async kind => {
    const wrong = 'incorrect-test-password';
    const operation = ({
      enrollment: 'enrollSignature', replacement: 'enrollSignature', deactivation: 'deactivateSignature',
      'controlled preview': 'previewSignature', 'signed issuance': 'issue',
    } as Record<string, string>)[kind];
    const payload = operation === 'enrollSignature'
      ? { signer, previous: kind === 'replacement' ? mark : null, method: 'Upload', image: png.toString('base64'),
          confirmed: true, evidence: 'Test authorisation', password: wrong }
      : operation === 'issue' ? { draft: 1, signer, signature: mark, stamp: null, officer: 'Test Officer',
          confirmed: true, token: '0'.repeat(64), password: wrong }
      : { id: mark, password: wrong };
    const read = vi.spyOn(Documents.prototype, 'signatureImage');
    const prepare = vi.spyOn(Documents.prototype, 'prepare');
    try {
      await expect(invoke(operation, payload)).rejects.toThrow();
      expect(documents.all("SELECT outcome FROM audit WHERE action='reauthenticate'")).toEqual([{ outcome: 'failure' }]);
      expect(read).not.toHaveBeenCalled();
      expect(prepare).not.toHaveBeenCalled();
      expect(electron.decode).not.toHaveBeenCalled();
      expect(electron.print).not.toHaveBeenCalled();
      expect(documents.all('SELECT id,active FROM doc_signatures')).toEqual([{ id: mark, active: 1 }]);
      expect(documents.all('SELECT id FROM doc_issued')).toEqual([]);
    } finally { read.mockRestore(); prepare.mockRestore(); }
  }
);

it('rejects an untrusted sender and a locked session before verifying preview credentials', async () => {
  const reauth = vi.spyOn(auth, 'reauthenticate');
  const request = { id: mark, password };
  await expect(invoke('previewSignature', request, {} as IpcMainInvokeEvent)).rejects.toThrow('Untrusted sender');
  auth.lock();
  await expect(invoke('previewSignature', request)).rejects.toThrow('Sign in required');
  expect(reauth).not.toHaveBeenCalled();
  expect(electron.print).not.toHaveBeenCalled();
});

it('destroys the preview window when locked during PDF generation and discards late output after unlock', async () => {
  let finish!: (pdf: Buffer) => void;
  electron.print.mockImplementation(() => new Promise<Buffer>(resolve => { finish = resolve; }));
  const preview = invoke('previewSignature', { id: mark, password });
  await vi.waitFor(() => expect(electron.print).toHaveBeenCalledOnce(), { timeout: 10000 });
  auth.lock();
  expect(electron.destroy).toHaveBeenCalledOnce();
  await auth.signIn(undefined, password);
  finish(Buffer.from('%PDF-fictional'));
  await expect(preview).rejects.toThrow();
  expect(electron.spawn).not.toHaveBeenCalled();
  expect(documents.all("SELECT id FROM audit WHERE action='document.signature.preview'")).toEqual([]);
});

it.each(['lock', 'logout'])('aborts an active raster helper on %s and suppresses a racing successful preview', async action => {
  electron.print.mockResolvedValue(Buffer.from('%PDF-fictional'));
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough() });
  let signal!: AbortSignal;
  electron.spawn.mockImplementation((_exe, _args, options) => { signal = options.signal; return child; });
  const preview = invoke('previewSignature', { id: mark, password });
  await vi.waitFor(() => expect(electron.spawn).toHaveBeenCalledOnce(), { timeout: 10000 });
  expect(signal.aborted).toBe(false);
  if (action === 'lock') auth.lock(); else auth.logout();
  expect(signal.aborted).toBe(true);
  // A completed helper can have its success event queued before Windows processes cancellation.
  child.stdout.write(Buffer.from(JSON.stringify({ pages: 1, images: ['ZmFrZQ=='] })));
  child.emit('close', 0);
  await expect(preview).rejects.toThrow();
  expect(documents.all("SELECT id FROM audit WHERE action='document.signature.preview'")).toEqual([]);
});

it('returns only a composite page after reauthentication and records the preview without image data', async () => {
  electron.print.mockResolvedValue(Buffer.from('%PDF-fictional'));
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough() });
  electron.spawn.mockImplementation(() => {
    queueMicrotask(() => {
      child.stdout.write(Buffer.from(JSON.stringify({ pages: 1, images: ['ZmFrZQ=='] })));
      child.emit('close', 0);
    });
    return child;
  });
  expect(await invoke('previewSignature', { id: mark, password })).toEqual({ image: 'data:image/jpeg;base64,ZmFrZQ==' });
  expect(documents.all("SELECT outcome,target FROM audit WHERE action='document.signature.preview'"))
    .toEqual([{ outcome: 'success', target: mark }]);
  const audit = JSON.stringify(documents.all('SELECT * FROM audit'));
  for (const secret of [password, png.toString('base64'), 'ZmFrZQ==', 'Fictional consent']) expect(audit).not.toContain(secret);
});
