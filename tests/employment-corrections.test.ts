import { beforeEach, afterEach, expect, it } from 'vitest';
import { openDb } from '../src/main/db';
import { Foundation } from '../src/main/foundation';
import { Personnel } from '../src/main/personnel';
import { EmploymentCorrections } from '../src/main/employment-corrections';
import { Documents, validateTemplate } from '../src/main/documents';
import * as p from '../src/shared/personnel';
import { exportRows } from '../src/main/sheets';

let people: Personnel,
  corrections: EmploymentCorrections,
  employee: number,
  docs: Documents;
const date = '2024-01-02';
const create = (name: string) =>
  people.create(
    p.registration.parse({
      employeeNo: name,
      personal: { firstName: 'Example', surname: name },
      commencement: date,
      assignment: {},
    }),
  );
const input = (
  target = employee,
  values: Record<string, number> = {},
  record = Number(people.profile(target).assignments[0].id),
): p.Correction => ({
  kind: 'assignment',
  employee: target,
  record,
  value: p.assignment.parse(values),
  reason: 'Complete fictional registration',
});
const apply = (i: p.Correction, note = '') =>
  corrections.commit({
    input: i,
    token: corrections.preview(i).token,
    password: 'test',
    confirmed: true,
    reconciliation: note,
  });
function unit(kind: (typeof p.kinds)[number], name: string) {
  people.saveMaster(p.master.parse({ kind, name }));
  return people.masters().units.find((u) => u.name === name)!.id;
}
beforeEach(async () => {
  people = new Personnel(new Foundation((await openDb(':memory:')).raw));
  people.raw
    .prepare('INSERT INTO users(id,name,username,password) VALUES(1,?,?,?)')
    .run('Example', 'example', 'fixture');
  corrections = new EmploymentCorrections(people);
  employee = create('Example');
  docs = new Documents(people, 'fixture');
});
afterEach(() => people.raw.close());
it('completes an initial assignment in place and keeps the before and after values', () => {
  const before = people.profile(employee),
    department = unit('department', 'Example dept'),
    position = unit('position', 'Example role'),
    site = unit('site', 'Example camp');
  const i = input(employee, { department, position, site });
  expect(corrections.preview(i).changes).toHaveLength(3);
  apply(i);
  const after = people.profile(employee);
  expect(after.row).toMatchObject({
    department: 'Example dept',
    position: 'Example role',
    site: 'Example camp',
  });
  expect(after.assignments).toHaveLength(1);
  expect(after.assignments[0].effective).toBe(date);
  expect(after.events).toEqual(before.events);
  expect(after.corrections).toHaveLength(1);
  const revision = people.raw
    .prepare('SELECT previous,proposed FROM employment_revisions')
    .get() as Record<string, string>;
  expect(JSON.parse(revision.previous).department).toBe(null);
  expect(JSON.parse(revision.proposed).department).toBe(department);
  expect(
    p.correction.safeParse({ ...i, effective: '2024-01-03' }).success,
  ).toBe(false);
});
it('corrects the selected historical assignment without changing a later transfer', () => {
  const original = people.profile(employee).assignments[0],
    site = unit('site', 'Historic'),
    later = unit('site', 'Current');
  people.lifecycle(
    p.lifecycle.parse({
      employee,
      action: 'Work-site transfer',
      effective: '2025-01-01',
      reason: 'Transfer',
      assignment: { site: later },
    }),
  );
  apply(input(employee, { site }, Number(original.id)));
  expect(people.row(employee).site).toBe('Current');
  expect(people.profile(employee).assignments[1]).toMatchObject({
    id: original.id,
    effective: date,
    site: 'Historic',
  });
  people.today = () => '2026-12-10';
  expect(() =>
    people.lifecycle(
      p.lifecycle.parse({
        employee,
        action: 'Promotion',
        effective: '2026-12-24',
        reason: 'Fixture',
      }),
    ),
  ).toThrow('2025-01-01 through ' + people.today());
});
it('requires reconciliation of posted leave and rejects stale reviews', () => {
  const i = input(employee, { site: unit('site', 'Camp') });
  const old = corrections.preview(i);
  people.raw.exec(
    "INSERT INTO leave_types(id,name,active,settings) VALUES(1,'Example',1,'{}')",
  );
  people.raw.prepare('INSERT INTO leave_accounts VALUES(?,1)').run(employee);
  people.raw
    .prepare(
      "INSERT INTO leave_ledger(employee,type,effective,kind,units,source,actor,reason,created) VALUES(?,1,?,'Opening',1000000,'fixture',1,'Synthetic',?)",
    )
    .run(employee, date, date);
  const posted = people.raw.prepare('SELECT * FROM leave_ledger').all();
  expect(() =>
    corrections.commit({
      input: i,
      token: old.token,
      password: 'x',
      confirmed: true,
      reconciliation: 'Verified',
    }),
  ).toThrow('changed');
  expect(() => apply(i)).toThrow('reconciliation');
  apply(i, 'Reviewed opening balance against fictional record');
  expect(people.raw.prepare('SELECT * FROM leave_ledger').all()).toEqual(
    posted,
  );
});
it('rejects self, missing and cyclic manager choices and allows unassignment', () => {
  const manager = create('Manager'),
    third = create('Third');
  expect(() => apply(input(employee, { manager: employee }))).toThrow('cycle');
  expect(() => apply(input(employee, { manager: 999 }))).toThrow();
  apply(input(employee, { manager }));
  apply(input(manager, { manager: third }));
  expect(() => apply(input(third, { manager: employee }))).toThrow('cycle');
  people.raw.prepare('UPDATE assignments SET manager=? WHERE employee=?').run(employee,third);
  expect(()=>apply(input(employee,{manager,site:unit('site','Fictional legacy site')}))).toThrow('cycle');
  apply(input(employee));
  expect(people.row(employee).manager).toBe(null);
});
it('validates contract chronology and preserves contract revisions', () => {
  const i: p.Correction = {
    kind: 'contract',
    employee,
    record: null,
    reason: 'Missing contract',
    value: p.contract.parse({
      type: 'Fixed term',
      start: date,
      expiry: '2024-12-31',
    }),
  };
  apply(i);
  const record = Number(people.profile(employee).contracts[0].id);
  people.lifecycle(
    p.lifecycle.parse({
      employee,
      action: 'Contract renewal',
      effective: '2025-01-01',
      reason: 'Renewal',
      contract: { type: 'Fixed term', start: '2025-01-01' },
    }),
  );
  expect(() =>
    apply({ ...i, record, value: { ...i.value, expiry: '2025-02-01' } }),
  ).toThrow('overlap');
  expect(
    p.contract.safeParse({ ...i.value, probation: '2023-01-01' }).success,
  ).toBe(false);
  apply({ ...i, record, value: { ...i.value, probation: '2024-03-01' } });
  expect(people.profile(employee).events).toHaveLength(2);
});
it('preserves identifiers in private profiles and requires explicit spreadsheet export selection', () => {
  const info = p.personal.parse({
    firstName: 'Example',
    surname: 'Employee',
    identityType: 'Other identification',
    identityNumber: '0000-xY/17',
  });
  people.personal(employee, info);
  expect(people.profile(employee).personal?.identityNumber).toBe('0000-xY/17');
  expect(people.search(p.query.parse({})).rows[0]).not.toHaveProperty(
    'identityNumber',
  );
  const spec = p.sheetExport.parse({
    query: {},
    columns: ['identityType', 'identityNumber'],
    confirmed: true,
    sensitive: false,
  });
  expect(() => exportRows(people, spec)).toThrow();
  expect(exportRows(people, { ...spec, sensitive: true })[1]).toEqual([
    'Other identification',
    '0000-xY/17',
  ]);
  expect(
    JSON.stringify(people.raw.prepare('SELECT * FROM audit').all()),
  ).not.toContain('0000-xY');
});
it('keeps identity placeholders opt-in and blocks issuance with missing data', () => {
  expect(() =>
    validateTemplate('GC', 'Example', '{{fullName}} {{identityNumber}}'),
  ).toThrow('Unsupported');
  expect(
    validateTemplate(
      'SC',
      'Example',
      '{{fullName}} {{basicSalary}} {{identityType}} {{identityNumber}}',
    ).size,
  ).toBe(4);
  const v = docs
    .catalog()
    .versions!.find((x) => x.code === 'EC' && x.number === 2)!;
  expect(v.approved).toBe(0);
  docs.templateState(v.id, 'Approve');
  const c = docs.saveDraft({
    employee,
    version: v.id,
    asOf: date,
    recipient: 'Example',
    detail: '',
    leave: null,
    replaces: null,
  });
  expect(() => docs.prepare(c.id)).toThrow('identification');
});
it('locks in issued snapshots when name, identity, organisation and contract are corrected', () => {
  const a = unit('department', 'First dept'),
    b = unit('position', 'First role'),
    s = unit('site', 'First site');
  apply(input(employee, { department: a, position: b, site: s }));
  apply({
    kind: 'contract',
    record: null,
    employee,
    value: p.contract.parse({ type: 'Initial', start: date }),
    reason: 'Complete contract',
  });
  const personal = p.personal.parse({
    firstName: 'Original',
    surname: 'Example',
    identityType: 'Passport',
    identityNumber: '0001-ab',
  });
  people.personal(employee, personal);
  const v = docs
    .catalog()
    .versions!.find((x) => x.code === 'EC' && x.number === 2)!;
  docs.templateState(v.id, 'Approve');
  const data = {
    employee,
    version: v.id,
    asOf: date,
    recipient: 'Example',
    detail: '',
    leave: null,
    replaces: null,
  };
  const c = docs.saveDraft(data),
    other = docs.saveDraft(data);
  const signer = docs.saveSigner({
    name: 'Example officer',
    title: 'HR',
    department: '',
    start: date,
    end: '',
    types: ['EC'],
    authorised: true,
    active: true,
    allowStamp: false,
  }).id;
  const choice = {
    draft: c.id,
    signer,
    stamp: null,
    officer: 'Example Officer',
  };
  const { id } = docs.commit(
    choice,
    docs.prepare(c.id, choice).token,
    Buffer.from('%PDF-Synthetic'),
  );
  const original = people.raw
    .prepare('SELECT pdf,hash,snapshot FROM doc_issued WHERE id=?')
    .get(id);
  people.personal(employee, {
    ...personal,
    firstName: 'Updated',
    identityType: 'Foreign national ID',
    identityNumber: '000002',
  });
  apply(
    input(employee, {
      department: unit('department', 'Second dept'),
      position: unit('position', 'Second role'),
      site: unit('site', 'Second site'),
    }),
    'Reviewed issued copy',
  );
  apply(
    {
      kind: 'contract',
      record: Number(people.profile(employee).contracts[0].id),
      employee,
      value: p.contract.parse({ type: 'Corrected', start: date }),
      reason: 'Correct classification',
    },
    'Reviewed issued copy',
  );
  expect(() => docs.prepare(other.id, { ...choice, draft: other.id })).toThrow(
    'source data changed',
  );
  const fresh = docs.read(other.id);
  docs.saveDraft({ ...data, id: other.id, revision: fresh.revision });
  const paper = docs.prepare(other.id).paper;
  for (const term of [
    'Updated',
    'Foreign national ID',
    '000002',
    'Second dept',
    'Second role',
    'Corrected',
  ])
    expect(paper.body).toContain(term);
  expect(
    people.raw
      .prepare('SELECT pdf,hash,snapshot FROM doc_issued WHERE id=?')
      .get(id),
  ).toEqual(original);
});
it('does not revive an older open contract after a subsequent fixed-term contract expires', () => {
 const initial=p.contract.parse({type:'Original agreement',start:date});
 apply({kind:'contract',record:null,employee,value:initial,reason:'Complete registration'});
 people.lifecycle(p.lifecycle.parse({employee,action:'Contract renewal',effective:'2024-05-01',reason:'Example renewal',contract:{type:'Fixed term',start:'2024-05-01',expiry:'2024-12-31'}}));
 const version=docs.saveVersion({code:'GC',name:'Contract record',description:'',subject:'Contract',body:'{{fullName}} {{contractType}}',effective:date,password:'fixture'}).id;
 docs.templateState(version,'Approve');
 const {id}=docs.saveDraft({employee,version,asOf:'2025-01-01',recipient:'Example',detail:'',leave:null,replaces:null});
 expect(()=>docs.prepare(id)).toThrow('contractType');
});
