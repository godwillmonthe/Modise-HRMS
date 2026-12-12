const assert = require('node:assert/strict');
const { join, resolve } = require('node:path');
const { mkdirSync, readFileSync, copyFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const Database = require('better-sqlite3');
module.exports = async ({
  evaluate,
  until,
  click,
  capture,
  fill,
  profile,
  password,
  resize,
}) => {
  const api = (group, method, value) =>
    evaluate(
      'window.hr.' + group + '.' + method + '(' + JSON.stringify(value) + ')',
    );
  const doc = (k, v) => api('documents', k, v),
    hr = (k, v) => api('personnel', k, v);
  const directory = profile + '-letters';
  mkdirSync(directory);
  const set = (selector, value) =>
    evaluate(
      "((el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));})(document.querySelector(" +
        JSON.stringify(selector) +
        '),' +
        JSON.stringify(value) +
        ')',
    );
  const getButton = (scope, text) =>
    evaluate(
      'Array.from(document.querySelectorAll(' +
        JSON.stringify(scope + ' button') +
        ')).find(b=>b.textContent===' +
        JSON.stringify(text) +
        ').click()',
    );
  await click('Employees');
  await click('Add employee');
  await until("document.querySelector('[name=firstName]')");
  await fill({
    firstName: 'Fictional',
    surname: 'Correction',
    employeeNo: 'DEMO-C',
    commencement: '2025-01-01',
    contractType: 'Fixed term',
    contractStart: '2025-01-01',
    expiry: '2027-12-31',
  });
  await until(
    "document.querySelector('.identity h2')?.textContent==='Fictional Correction'",
  );
  const id = (await hr('search', { search: 'DEMO-C' })).rows[0].id;
  const versions = (await doc('catalog', null)).versions,
    ec = versions.find((v) => v.code === 'EC'),
    gc = versions.find((v) => v.code === 'GC');
  for (const version of [ec, gc])
    await doc('templateState', { id: version.id, action: 'Approve', password });
  const signer = (
    await doc('saveSigner', {
      password,
      value: {
        name: 'Sky Example',
        title: 'Fictional officer',
        department: '',
        start: '2020-01-01',
        end: '',
        types: ['GC', 'EC'],
        active: true,
        authorised: true,
        allowStamp: false,
      },
    })
  ).id;
  const make = async (version) =>
    (
      await doc('saveDraft', {
        employee: id,
        version,
        asOf: '2025-06-01',
        recipient: 'Example Review Office',
        detail: 'Fictional quality review sample.',
        leave: null,
        replaces: null,
      })
    ).id;
  const issue = async (draft) => {
    const choice = {
      draft,
      signer,
      stamp: null,
      officer: 'Example supervisor',
    };
    const { token } = await doc('review', choice);
    return doc('issue', { ...choice, token, password, confirmed: true });
  };
  const prior = await issue(await make(gc.id));
  const readArchive = () => {
    const db = new Database(join(profile, 'database', 'baroju.db'), {
      readonly: true,
    });
    try {
      return db
        .prepare('SELECT hash,pdf,snapshot FROM doc_issued WHERE id=?')
        .get(prior.id);
    } finally {
      db.close();
    }
  };
  const original = readArchive(),
    draft = await make(ec.id);
  await hr('register', {
    employeeNo: 'DEMO-M',
    personal: { firstName: 'Fictional', surname: 'Manager' },
    commencement: '2024-01-01',
    assignment: {},
  });
  await click('Employment');
  await capture('phase41-employment');
  await click('Correct Record');
  await until("document.querySelector('.correction-dialog[open]')");
  await capture('phase41-correction');
  await set(
    '.correction-dialog input[name=reason]',
    'Complete original registration',
  );
  for (const [kind, name] of [
    ['department', 'Example Operations'],
    ['position', 'Example coordinator'],
    ['site', 'Example camp'],
  ]) {
    await getButton('.correction-dialog', 'Create ' + kind);
    const selector = '.correction-dialog dialog[open] input';
    await set(selector, name);
    if (kind === 'department') await capture('phase41-inline-department');
    await getButton('.correction-dialog dialog[open]', 'Create and select');
    await until("!document.querySelector('.correction-dialog dialog[open]')");
    assert.ok(
      await evaluate(
        "document.querySelector('.correction-dialog [name=" +
          kind +
          "]').value",
      ),
    );
  }
  await set('.correction-dialog input[type=search]', 'DEMO-M');
  await until("document.querySelector('.correction-dialog li button')");
  await capture('phase41-manager');
  await evaluate(
    "document.querySelector('.correction-dialog li button').click()",
  );
  await getButton('.correction-dialog', 'Review correction');
  await until(
    "document.querySelector('.correction-dialog [name=reconciliation]')",
  );
  await set(
    '.correction-dialog [name=reconciliation]',
    'Original correspondence checked and retained.',
  );
  await set('.correction-dialog [name=password]', password);
  await getButton('.correction-dialog', 'Confirm and save correction');
  await until(
    "document.querySelector('.correction-dialog dialog[open] .primary-action')",
  );
  await evaluate(
    "document.querySelector('.correction-dialog dialog[open] .primary-action').click()",
  );
  await until("!document.querySelector('.correction-dialog')");
  const updated = await hr('profile', id);
  assert.equal(updated.assignments.length, 1);
  assert.equal(updated.events.length, 1);
  assert.equal(updated.row.commencement, '2025-01-01');
  assert.equal(updated.corrections.length, 1);
  await click('Personal information');
  await click('Edit employee information');
  await until("document.querySelector('[name=identityType]')");
  await evaluate(
    "document.querySelector('[name=identityType]').value='Foreign national ID'",
  );
  await set('[name=identityNumber]', '0007-X-demo');
  await evaluate("document.querySelector('[name=identityType]').scrollIntoView({block:'center'})");
  await capture('phase41-identification');
  await click('Save personal information');
  await until("!document.querySelector('[name=identityNumber]')");
  const changed = await doc('readDraft', draft);
  assert.equal(changed.draft.sourceChanged, 1);
  await doc('saveDraft', {
    id: draft,
    revision: changed.draft.revision,
    employee: id,
    version: ec.id,
    asOf: '2025-06-01',
    recipient: 'Example Review Office',
    detail: 'Fictional quality review sample.',
    leave: null,
    replaces: null,
  });
  await click('Documents');
  await until("document.querySelector('.correspondence')");
  await getButton('.correspondence', 'Register');
  await until(
    "Array.from(document.querySelectorAll('.correspondence tr')).some(r=>r.textContent.includes('Unnumbered draft'))",
  );
  await evaluate(
    "Array.from(document.querySelectorAll('.correspondence tr')).find(r=>r.textContent.includes('Unnumbered draft')).querySelector('button').click()",
  );
  await until("document.querySelector('.draft-preview img')?.naturalWidth>0");
  resize(1920, 1080);
  await evaluate(
    "document.querySelector('.draft-preview img').scrollIntoView({block:'start'})",
  );
  await capture('phase41-confirmation-preview');
  const issued = await issue(draft);
  await doc('exportPDF', { id: issued.id, draft: false });
  const filename = join(directory, issued.message.replace(/\//g, '-') + '.pdf');
  const content = execFileSync('pdftotext', [filename, '-'], {
    encoding: 'utf8',
  });
  assert.ok(content.includes('Foreign national ID'));
  assert.ok(content.includes('0007-X-demo'));
  const evidence = resolve('out', 'phase41');
  mkdirSync(evidence, { recursive: true });
  copyFileSync(
    filename,
    join(evidence, 'fictional-employment-confirmation.pdf'),
  );
  assert.deepEqual(readArchive(), original);
  await click('Settings');
  await until("document.querySelector('[name=appearance]')");
  await evaluate("document.querySelector('[name=appearance]').value='dark';document.querySelector('[name=appearance]').form.requestSubmit()");
  await until("document.querySelector('.shell').dataset.theme==='dark'");
  await click('Employees');
  await until("document.querySelector('tbody')?.textContent.includes('Fictional Correction')");
  await click('Fictional Correction');await until("document.querySelector('.identity h2')?.textContent==='Fictional Correction'");await click('Employment');await click('Correct Record');
  await until("document.querySelector('.correction-dialog[open]')");
  await capture('phase41-correction-dark');
};
