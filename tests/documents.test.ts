import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { openDb } from '../src/main/db';
import { Foundation } from '../src/main/foundation';
import { Personnel } from '../src/main/personnel';
import {
  digest,
  Documents,
  documentSpace,
  validateTemplate,
} from '../src/main/documents';
import { registration, pay, lifecycle } from '../src/shared/personnel';
import * as m from '../src/shared/documents';
import { paperHTML } from '../src/main/document-output';

let docs: Documents, employee: number, signer: number;
const pdf = Buffer.from('%PDF-1.7\nFictional archive fixture');
beforeEach(async () => {
  const { raw } = await openDb(':memory:');
  raw
    .prepare('INSERT INTO users(id,name,username,password) VALUES(1,?,?,?)')
    .run('Fictional Admin', 'example', 'fixture');
  const people = new Personnel(new Foundation(raw));
  docs = new Documents(people, digest('fictional letterhead'));
  people.saveMaster({ kind: 'position', name: 'Example role', active: true });
  employee = people.create(
    registration.parse({
      employeeNo: 'TEST',
      personal: { firstName: 'Fictional', surname: 'Sample' },
      commencement: '2020-01-01',
      assignment: { position: people.masters().units[0].id },
    }),
  );
  signer = docs.saveSigner({
    name: 'Example Officer',
    title: 'Example Manager',
    department: '',
    start: '2020-01-01',
    end: '',
    active: true,
    authorised: true,
    allowStamp: false,
    types: ['EC', 'SC'],
  }).id;
});
afterEach(() => docs.raw.close());
function draft(code: m.Code = 'EC', replaces: number | null = null) {
  const version = docs.catalog().versions!.find((x) => x.code === code && x.number === 1)!;
  docs.templateState(version.id, 'Approve');
  const id = docs.saveDraft({
    employee,
    asOf: '2024-01-01',
    recipient: 'Fictional recipient',
    detail: '',
    version: version.id,
    leave: null,
    replaces,
  }).id;
  return { draft: id, signer, stamp: null, officer: 'Fictional officer' };
}
const issue = (choice: ReturnType<typeof draft>) =>
  docs.commit(choice, docs.prepare(choice.draft, choice).token, pdf);
describe('official correspondence', () => {
  it('requires approved wording and rejects unsupported fields or unresolved values', () => {
    const version = docs.catalog().versions![0];
    expect(version.approved).toBe(0);
    expect(() =>
      docs.saveDraft({
        employee,
        version: version.id,
        asOf: '2024-01-01',
        recipient: 'Sample',
        detail: '',
        leave: null,
        replaces: null,
      }),
    ).toThrow('approved');
    expect(() =>
      validateTemplate('EC', 'Hello', m.examples.EC + ' {{basicSalary}}'),
    ).toThrow('Unsupported');
    expect(() => validateTemplate('EC', 'Hello', '{{fullName}}')).toThrow(
      'Required',
    );
    expect(() => validateTemplate('GC', '<header>', m.examples.GC)).toThrow(
      'plain text',
    );
    const c = draft('SC');
    expect(() => docs.prepare(c.draft, c)).toThrow('compensation');
  });
  it('pins the template and historical pay rate and preserves the originally archived bytes', () => {
    const rate = pay.parse({
      basic: 12345,
      currency: 'BWP',
      start: '2023-01-01',
      reason: 'Fixture',
      allowances: [],
    });
    docs.people.compensation(employee, rate);
    docs.people.compensation(employee, {
      ...rate,
      basic: 34567,
      start: '2025-01-01',
    });
    const c = draft('SC'),
      p = docs.prepare(c.draft, c);
    expect(p.paper.body).toContain('BWP 123.45');
    const issued = issue(c);
    docs.people.compensation(employee, {
      ...rate,
      basic: 45678,
      start: '2026-01-01',
    });
    docs.saveVersion({
      ...m.version.parse({
        code: 'SC',
        name: 'New version',
        description: '',
        subject: 'Salary',
        body: m.examples.SC,
        effective: '2024-01-01',
      }),
      password: 'fixture',
    });
    expect(docs.bytes(issued.id)).toMatchObject({ pdf, hash: digest(pdf) });
    expect(() =>
      docs.run('UPDATE doc_issued SET snapshot=? WHERE id=?', '{}', issued.id),
    ).toThrow('immutable');
    expect(() =>
      docs.run(
        'UPDATE doc_templates SET body=? WHERE id=?',
        'changed',
        p.template.id,
      ),
    ).toThrow();
  });
  it('allocates one reference on commit and rejects stale reviews and repeat issuance', () => {
    const a = draft(),
      b = draft(),
      before = docs.prepare(b.draft, b);
    expect(docs.catalog().sequences).toEqual([]);
    expect(issue(a).message).toMatch(/\/0001$/);
    expect(() => docs.commit(b, before.token, pdf)).toThrow('changed');
    expect(issue(b).message).toMatch(/\/0002$/);
    expect(() => issue(b)).toThrow('missing');
  });
  it('retains historical position and exact PDF after a later position change', () => {
    const c = draft(),
      issued = issue(c);
    docs.people.saveMaster({
      kind: 'position',
      name: 'Fictional Lead',
      active: true,
    });
    const role = docs.people
      .masters()
      .units.find((x) => x.name === 'Fictional Lead')!;
    docs.people.lifecycle(
      lifecycle.parse({
        employee,
        action: 'Position change',
        effective: '2025-06-01',
        reason: 'Fictional transfer',
        assignment: { position: role.id },
      }),
    );
    const historical = draft();
    expect(docs.prepare(historical.draft).paper.body).toContain('Example role');
    expect(docs.people.row(employee).position).toBe('Fictional Lead');
    expect(docs.bytes(issued.id).pdf).toEqual(pdf);
  });
  it('rolls back reference, archive and draft removal when history insertion fails', () => {
    const c = draft();
    docs.raw.exec(
      "CREATE TRIGGER fail_fixture BEFORE INSERT ON doc_history BEGIN SELECT RAISE(ABORT,'fixture failure'); END",
    );
    expect(() => issue(c)).toThrow('fixture failure');
    expect(docs.read(c.draft).revision).toBe(1);
    expect(docs.catalog().sequences).toEqual([]);
    expect(docs.all('SELECT id FROM doc_issued')).toEqual([]);
  });
  it('enforces signatory and stamp permission and suppresses stamps in draft output', () => {
    const c = draft(),
      stamp = docs.saveStamp('Fictional', Buffer.from('fixture')).id;
    expect(() => docs.prepare(c.draft, { ...c, stamp })).toThrow('Stamp use');
    expect(() => docs.prepare(c.draft, { ...c, signer: 999 })).toThrow(
      'ineligible',
    );
    const html = paperHTML(
      { ...docs.prepare(c.draft).paper, recipient: 'Example <Recipient>' },
      Buffer.from('brand'),
      Buffer.from('stamp'),
    );
    expect(html).toContain('DRAFT');
    expect(html).not.toContain('alt="Company stamp"');
    expect(html).toContain('&lt;Recipient&gt;');
  });
  it('retains superseded and voided originals and excludes private details from audit metadata', () => {
    const a = issue(draft());
    const b = issue(draft('EC', a.id));
    docs.void(b.id, 'Private fictional explanation');
    for (const [id, status] of [
      [a.id, 'Superseded'],
      [b.id, 'Voided'],
    ] as const) {
      expect(
        docs.list({ status, search: '', code: '', page: 0 }).items?.[0].id,
      ).toBe(id);
      expect(docs.bytes(id).pdf).toEqual(pdf);
    }
    expect(() => docs.void(b.id, 'again')).toThrow();
    expect(JSON.stringify(docs.all('SELECT * FROM audit'))).not.toContain(
      'Private fictional explanation',
    );
  });
  it('archives a representative run of sample-sized letters until the aggregate limit and preserves the last draft', () => {
    const sample = readFileSync('docs/samples/phase4/BRJ-HR-EC-2026-0001.pdf');
    const count = Math.floor((32 * 1024 * 1024) / sample.length);
    for (let i = 0; i < count; i++) {
      const c = draft();
      docs.commit(c, docs.prepare(c.draft, c).token, sample);
    }
    const overflow = draft();
    expect(() =>
      docs.commit(
        overflow,
        docs.prepare(overflow.draft, overflow).token,
        sample,
      ),
    ).toThrow('limit');
    expect(docs.read(overflow.draft).employee).toBe(employee);
    expect(docs.catalog().sequences![0].next).toBe(count + 1);
  });
  it('rejects incomplete confirmation, extraneous fields and incompatible signatories', () => {
    expect(m.ops.issue.safeParse({ confirmed: false }).success).toBe(false);
    expect(
      m.ops.archivePage.safeParse({ id: 1, page: 0, path: 'file.pdf' }).success,
    ).toBe(false);
    const c = draft();
    docs.saveSigner({ ...docs.catalog().signers![0], end: '2020-01-02' });
    expect(() => docs.prepare(c.draft, c)).toThrow('ineligible');
  });
  it('retains long legal names and postal addresses and permits absent optional contact fields', () => {
    const person = registration.parse({
      employeeNo: 'SYN-LONG',
      personal: { firstName: 'Fictional', surname: 'Example'.repeat(10) },
      commencement: '2020-01-01',
      assignment: { position: docs.people.masters().units[0].id },
    });
    const id = docs.people.create(person);
    const choice = draft();
    const source = docs.read(choice.draft);
    const recipient = Array(12)
      .fill('Fictional address for a correspondence layout check')
      .join('\n');
    const saved = docs.saveDraft({
      employee: id,
      version: source.version,
      recipient,
      asOf: source.asOf,
      detail: '',
      leave: null,
      replaces: null,
    });
    const { paper } = docs.prepare(saved.id);
    expect(paper.body).toContain(person.personal.surname);
    expect(paper.recipient).toBe(recipient);
    expect(paperHTML(paper, Buffer.from('brand'))).toContain(
      'overflow-wrap:anywhere',
    );
  });
  it('keeps prior separations out of a service certificate for a later active employment spell', () => {
    for (const [action, effective] of [
      ['Resignation', '2022-01-01'],
      ['Re-employment', '2023-01-01'],
    ]) {
      docs.people.lifecycle(
        lifecycle.parse({
          employee,
          action,
          effective,
          reason: 'Fictional change',
        }),
      );
    }
    const version = docs.saveVersion({
      code: 'CS',
      name: 'Service end certificate',
      description: '',
      subject: 'Service',
      body: m.examples.CS + ' Recorded end {{endDate}}.',
      effective: '2020-01-01',
      password: 'fixture',
    }).id;
    docs.templateState(version, 'Approve');
    const input = {
      employee,
      version,
      asOf: '2022-06-01',
      recipient: 'Fictional',
      detail: '',
      leave: null,
      replaces: null,
    };
    expect(docs.prepare(docs.saveDraft(input).id).paper.body).toContain(
      'Recorded end 2022-01-01',
    );
    expect(() =>
      docs.prepare(docs.saveDraft({ ...input, asOf: '2024-01-01' }).id),
    ).toThrow('endDate');
  });
  it('requires annual reconciliation after restore and enforces storage ceilings', () => {
    const c = draft();
    docs.run('UPDATE doc_config SET recovery=1');
    expect(() => issue(c)).toThrow('Reconcile');
    const year = Number(docs.people.today().slice(0, 4));
    docs.sequence({
      code: 'EC',
      year,
      next: 42,
      prefix: 'BRJ/HR',
      confirm: true,
      password: 'fixture',
    });
    expect(issue(c).message).toMatch(/\/0042$/);
    expect(() => documentSpace(docs.raw, 5 * 1024 * 1024 + 1)).toThrow('limit');
  });
});
