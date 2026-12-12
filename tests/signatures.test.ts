import { afterEach, beforeEach, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Documents, digest } from '../src/main/documents';
import { openDb } from '../src/main/db';
import { Personnel } from '../src/main/personnel';
import { Foundation } from '../src/main/foundation';
import { registration } from '../src/shared/personnel';
import * as m from '../src/shared/documents';
import {
  hasSignatureInk,
  inspectSignatureImage,
  pngPixelsOnly,
} from '../src/shared/signature-image';
import { paperHTML } from '../src/main/document-output';

const asset = readFileSync('tests/fixtures/fictional-stamp.png'),
  source = asset.toString('base64'),
  name = 'Synthetic officer';
let store: Documents, signer: number, employee: number;
const owner = {
  name,
  title: 'Fictional officer',
  department: 'Demo',
  start: '2020-01-01',
  end: '',
  types: ['GC'] as m.Code[],
  active: true,
  authorised: true,
  allowStamp: true,
};
beforeEach(async () => {
  const { raw } = await openDb(':memory:');
  raw
    .prepare('INSERT INTO users(id,name,username,password) VALUES(1,?,?,?)')
    .run('Demo', 'example', 'fixture');
  const people = new Personnel(new Foundation(raw));
  store = new Documents(people, 'brand');
  signer = store.saveSigner(owner).id;
  employee = people.create(
    registration.parse({
      employeeNo: 'SIG',
      personal: { firstName: 'Test', surname: 'Example' },
      commencement: '2020-01-01',
      assignment: {},
    }),
  );
});
afterEach(() => store.raw.close());
function enroll(previous: number | null = null) {
  const header = inspectSignatureImage(asset);
  return store.enrollSignature(
    {
      signer,
      previous,
      method: 'Draw',
      image: source,
      confirmed: true,
      evidence: 'Example consent',
      password: 'fixture',
    },
    asset,
    header.width,
    header.height,
  ).id;
}
function draft(
  signatureRule: m.Version['signatureRule'] = 'Optional',
  stampRule: m.Version['stampRule'] = 'Optional',
) {
  const version = store.saveVersion({
    code: 'GC',
    name: 'Example',
    description: '',
    subject: 'Example',
    body: '{{fullName}}',
    effective: '2020-01-01',
    signatureRule,
    stampRule,
    password: 'fixture',
  }).id;
  store.templateState(version, 'Approve');
  return store.saveDraft({
    employee,
    version,
    asOf: '2025-01-01',
    recipient: 'Example',
    detail: '',
    leave: null,
    replaces: null,
  }).id;
}
const selection = (
  id: number,
  signature: number | null = null,
  stamp: number | null = null,
) => ({
  draft: id,
  signer,
  signature,
  stamp,
  officer: 'Synthetic officer reference',
});
const pdf = Buffer.from('%PDF-Synthetic test object');
it('bounds and checks the encoded image before decoding', () => {
  expect(inspectSignatureImage(asset)).toMatchObject({
    width: 320,
    height: 120,
    mime: 'image/png',
  });
  expect(inspectSignatureImage(pngPixelsOnly(asset))).toMatchObject({
    width: 320,
    height: 120,
  });
  for (const bytes of [
    Buffer.from('<svg/>'),
    asset.subarray(0, 32),
    Buffer.concat([asset, Buffer.from('extra')]),
    Buffer.alloc(2097153),
  ])
    expect(() => inspectSignatureImage(bytes)).toThrow();
  const huge = Buffer.from(asset);
  huge.writeUInt32BE(9000, 16);
  expect(() => inspectSignatureImage(huge)).toThrow();
});
it('rejects uniform or transparent marks and accepts visible ink', () => {
  expect(hasSignatureInk(new Uint8Array(512))).toBe(false);
  expect(hasSignatureInk(new Uint8Array(512).fill(255))).toBe(false);
  const pixels = new Uint8Array(512).fill(255);
  for (let n = 0; n < 18; n++) {
    pixels[n * 4] = pixels[n * 4 + 1] = pixels[n * 4 + 2] = 0;
  }
  expect(hasSignatureInk(pixels)).toBe(true);
});
it('requires confirmed authorisation and retires the previous version atomically', () => {
  expect(
    m.ops.enrollSignature.safeParse({
      signer,
      method: 'Scan',
      previous: null,
      image: source,
      confirmed: false,
      evidence: 'Example',
      password: 't',
    }).success,
  ).toBe(false);
  const a = enroll();
  expect(() => enroll(null)).toThrow('configuration changed');
  const b = enroll(a);
  expect(store.catalog().signatures).toMatchObject([
    { id: b, version: 2, active: 1, confirmed: 1, actor: 1 },
    { id: a, version: 1, active: 0 },
  ]);
  expect(JSON.stringify(store.catalog())).not.toContain(source);
  expect(() =>
    store.run(
      'UPDATE doc_signatures SET content=? WHERE id=?',
      Buffer.from('new'),
      a,
    ),
  ).toThrow();
  const id = draft();
  expect(() => store.prepare(id, selection(id, b))).not.toThrow();
  store.deactivateSignature(b);
  expect(() => store.prepare(id, selection(id, b))).toThrow('active signature');
});
it('enforces template mark requirements, permitted types and exact signature ownership', () => {
  const mark = enroll(),
    stamp = store.saveStamp('Demo', asset).id,
    id = draft('Required', 'Required');
  expect(() => store.prepare(id, selection(id, null, stamp))).toThrow(
    'required signature',
  );
  expect(() => store.prepare(id, selection(id, mark))).toThrow(
    'required stamp',
  );
  const other = store.saveSigner({ ...owner, name: 'Different officer' }).id;
  expect(() =>
    store.prepare(id, { ...selection(id, mark, stamp), signer: other }),
  ).toThrow('belonging');
  store.saveSigner({ ...owner, id: other, types: ['EC'] });
  expect(() =>
    store.prepare(id, { ...selection(id, null, stamp), signer: other }),
  ).toThrow('ineligible');
  expect(() => store.prepare(id, selection(id, mark, stamp))).not.toThrow();
  const blocked = draft('Forbidden', 'Forbidden');
  expect(() => store.prepare(blocked, selection(blocked, mark))).toThrow(
    'prohibits',
  );
  expect(() => store.prepare(blocked, selection(blocked, null, stamp))).toThrow(
    'prohibits',
  );
  expect(store.prepare(blocked, selection(blocked)).signature).toBeUndefined();
  store.deactivateSignature(mark);
  expect(() => store.prepare(id, selection(id, mark, stamp))).toThrow(
    'active signature',
  );
});
it('preserves legacy approval rules and invalidates authority when the signatory changes', () => {
  expect(
    store
      .catalog()
      .versions!.every(
        (v) => v.signatureRule === 'Forbidden' && v.stampRule === 'Optional',
      ),
  ).toBe(true);
  const mark = enroll();
  store.saveSigner({ ...owner, id: signer, authorised: false });
  expect(store.signatureImage(mark).active).toBe(0);
  expect(() => enroll()).toThrow('authorisation');
});
it('renders draft layout placeholders without embedding either selected asset', () => {
  const c = selection(
    draft('Required', 'Required'),
    enroll(),
    store.saveStamp('Example', asset).id,
  );
  const p = store.prepare(c.draft, c);
  const html = paperHTML(
    { ...p.paper, draft: true },
    Buffer.from('brand'),
    asset,
    asset,
  );
  expect(html).toContain('DRAFT');
  expect(html).toContain('Signature position');
  expect(html).toContain('Stamp position');
  expect(html).not.toContain(source);
  expect(paperHTML(p.paper, Buffer.from('brand'), asset, asset)).toContain(
    source,
  );
});
it('binds review to asset versions and retains the exact archive and hashes after replacement', () => {
  const mark = enroll(),
    c = selection(draft(), mark, store.saveStamp('Example', asset).id);
  const p = store.prepare(c.draft, c);
  const result = store.commit(c, p.token, pdf);
  const snapshot = JSON.parse(
    store.one<{ snapshot: string }>(
      'SELECT snapshot FROM doc_issued WHERE id=?',
      result.id,
    )!.snapshot,
  );
  expect(snapshot.signature).toEqual({
    id: mark,
    version: 1,
    hash: digest(asset),
  });
  expect(snapshot.stampHash).toBe(digest(asset));
  const pending = selection(draft(), mark),
    review = store.prepare(pending.draft, pending);
  enroll(mark);
  expect(() => store.commit(pending, review.token, pdf)).toThrow();
  expect(store.bytes(result.id).pdf).toEqual(pdf);
  expect(store.catalog().sequences![0].next).toBe(2);
  expect(JSON.stringify(store.all('SELECT * FROM audit'))).not.toContain(
    'Example consent',
  );
});
it('binds final review to the selected officer and stamp record even when image hashes match', () => {
  const id = draft();
  const stamp = store.saveStamp('Fixture first stamp', asset).id;
  const otherStamp = store.saveStamp('Fixture second stamp', asset).id;
  const otherSigner = store.saveSigner({ ...owner, name: 'Second fictional officer' }).id;
  const original = selection(id, null, stamp);
  const reviewed = store.prepare(id, original);

  for (const changed of [
    { ...original, signer: otherSigner },
    { ...original, stamp: otherStamp },
    { ...original, officer: 'Updated fictional approval reference' },
  ]) {
    expect(() => store.commit(changed, reviewed.token, pdf)).toThrow('Review changed');
  }
  expect(store.all('SELECT id FROM doc_issued')).toEqual([]);
  expect(store.catalog().sequences).toEqual([]);
  expect(store.commit(original, reviewed.token, pdf).message).toBe(reviewed.paper.reference);
});

it('rolls back a signed issuance when the archive and lifecycle cannot commit together', () => {
  const c = selection(draft(), enroll());
  store.raw.exec(
    "CREATE TRIGGER fail_signature_fixture BEFORE INSERT ON doc_history BEGIN SELECT RAISE(ABORT,'Fixture failure'); END",
  );
  expect(() => store.commit(c, store.prepare(c.draft, c).token, pdf)).toThrow();
  expect(store.catalog().sequences).toEqual([]);
  expect(store.all('SELECT id FROM doc_issued')).toEqual([]);
  expect(store.read(c.draft).employee).toBe(employee);
});

it('requires fresh review after an edit even if HR restores the original wording', () => {
  const id = draft();
  const choice = selection(id, enroll());
  const original = store.prepare(id, choice);
  const edit = (detail: string) => {
    const { revision, employee, version, asOf, recipient, leave, replaces } = store.read(id);
    store.saveDraft({ id, revision, employee, version, asOf, recipient, leave, replaces, detail });
  };
  edit('Temporary fictional edit');
  edit(original.draft.detail);
  expect(store.prepare(id, choice).paper.body).toBe(original.paper.body);
  expect(() => store.commit(choice, original.token, pdf)).toThrow('Review changed');
  expect(store.catalog().sequences).toEqual([]);
});

it('keeps restored grants gated across reopen, separately from annual numbering', async () => {
  const stamp = store.saveStamp('Fictional stamp', asset).id;
  const original = selection(draft(), enroll(), stamp);
  const issued = store.commit(original,store.prepare(original.draft,original).token,pdf);
  const choice = selection(draft(),original.signature,stamp);
  store.raw.exec('UPDATE doc_config SET recovery=1; UPDATE doc_sequences SET verified=1');
  store.people.auth.log('restore.complete','backup','success',null,null);
  const folder = mkdtempSync(join(tmpdir(),'baroju-authority-review-'));
  const filename = join(folder,'fixture.db');
  try {
    await store.raw.backup(filename);
    const reopened = await openDb(filename);
    try {
      const service = new Documents(new Personnel(new Foundation(reopened.raw)),'brand');
      const inventory = service.catalog().authorityReview!;
      expect(inventory).toMatch(/^[a-f0-9]{64}$/);
      for (const marked of [choice,{...choice,stamp:null},{...choice,signature:null}])
        expect(()=>service.prepare(choice.draft,marked)).toThrow('restored signing authority');
      expect(()=>service.prepare(choice.draft,{...choice,signature:null,stamp:null})).not.toThrow();
      const confirm={inventory,reference:'DEMO-42',confirmed:true as const,password:'fixture'};
      service.saveStamp('Another fictional stamp',asset);
      expect(()=>service.reconcileAuthority(confirm)).toThrow('inventory changed');
      service.reconcileAuthority({...confirm,inventory:service.catalog().authorityReview!});
      expect(service.catalog().authorityReview).toBeUndefined();
      expect(()=>service.reconcileAuthority(confirm)).toThrow();
      const next = service.commit(choice,service.prepare(choice.draft,choice).token,pdf);
      expect(next.message).not.toBe(issued.message);
      expect(service.bytes(issued.id).pdf).toEqual(pdf);
      service.people.auth.log('restore.complete','backup','success',null,null);
      expect(service.catalog().authorityReview).toBeTruthy();
    } finally {reopened.raw.close();}
  } finally {rmSync(folder,{recursive:true,force:true});}
});
