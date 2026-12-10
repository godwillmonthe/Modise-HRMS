const { execFileSync } = require('node:child_process');
const {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
} = require('node:fs');
const { resolve, join } = require('node:path');
const assert = require('node:assert/strict');
const directory = process.argv[2] + '-letters';
const evidence = resolve('out', 'phase4');
const api = (evaluate) => (method, value) =>
  evaluate('window.hr.documents.' + method + '(' + JSON.stringify(value) + ')');
exports.create = async ({
  resize,
  evaluate,
  until,
  click,
  capture,
  employee,
  password,
}) => {
  mkdirSync(directory, { recursive: true });
  mkdirSync(evidence, { recursive: true });
  const doc = api(evaluate),
    types = ['EC', 'SC', 'LA', 'CS'];
  const { versions } = await doc('catalog', null);
  const signer = (
    await doc('saveSigner', {
      password,
      value: {
        name: 'Rowan Example',
        title: 'Fictional authorising officer',
        department: 'Demonstration',
        start: '2020-01-01',
        end: '',
        types,
        authorised: true,
        active: true,
        allowStamp: true,
      },
    })
  ).id;
  const stamp = (
    await doc('importStamp', { password, name: 'Fictional demonstration mark' })
  ).id;
  assert.ok(stamp);
  const nav = (text) =>
    evaluate(
      "Array.from(document.querySelectorAll('.correspondence button')).find(b=>b.textContent===" +
        JSON.stringify(text) +
        ').click()',
    );
  const match = (selector, part) =>
    until(
      'Array.from(document.querySelectorAll(' +
        JSON.stringify(selector) +
        ')).some(b=>b.textContent.includes(' +
        JSON.stringify(part) +
        '))',
    );
  for (const code of types)
    await doc('templateState', {
      password,
      id: versions.find((v) => v.code === code && v.number === 1).id,
      action: 'Approve',
    });
  await click('Documents');
  await match('.correspondence h2', 'Document centre');
  await capture('phase4-centre');
  resize(1920, 1080);
  await capture('phase4-centre-1920');
  resize(1366, 768);
  await nav('Create');
  await match('.template-cards button', 'Employment');
  await capture('phase4-template-selection');
  const files = {};
  for (const code of types) {
    const version = versions.find((v) => v.code === code && v.number === 1);
    const value = {
      employee,
      version: version.id,
      asOf: '2025-08-01',
      recipient:
        'Fictional Recipient\nExample Records Office\nDemonstration address',
      detail:
        'Fictional sample for document quality review only.' +
        (code === 'CS'
          ? '\n\n' +
            (
              'This fictional paragraph verifies multi-page service correspondence and text flow. '.repeat(
                6,
              ) + '\n\n'
            ).repeat(8)
          : ''),
      leave: code === 'LA' ? 1 : null,
      replaces: null,
    };
    const draft = (await doc('saveDraft', value)).id;
    await nav('Overview');
    await evaluate(
      "Array.from(document.querySelectorAll('.correspondence .metric-card')).find(b=>b.textContent.includes('Draft')).click()",
    );
    await match('.correspondence tbody tr', version.name);
    await evaluate(
      "Array.from(document.querySelectorAll('.correspondence tr')).find(r=>r.textContent.includes(" +
        JSON.stringify(version.name) +
        ")&&r.textContent.includes('Unnumbered')).querySelector('button').click()",
    );
    await until("document.querySelector('.draft-preview img')?.naturalWidth>0");
    if (code === 'EC') await capture('phase4-a4-preview');
    await nav('Edit draft');
    await match('.correspondence h2', version.name + ' draft');
    if (code !== 'CS') await capture('phase4-create-' + code);
    if (code === 'EC') {
      const path = join(directory, 'DRAFT-' + draft + '.pdf');
      if (existsSync(path)) renameSync(path, path + '.previous');
      await doc('exportPDF', { id: draft, draft: true });
      assert.match(
        execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' }),
        /DRAFT/,
      );
    }
    const choice = {
      draft,
      signer,
      stamp: code === 'EC' ? stamp : null,
      officer: 'Example supervisor (fictional authorisation)',
    };
    const { token } = await doc('review', choice);
    let result;
    if (code === 'EC') {
      await nav('Save draft and preview');
      await until(
        "document.querySelector('.draft-preview img')?.naturalWidth>0",
      );
      await evaluate(
        "const f=document.querySelector('[name=officer]').form; f.elements.officer.value=" +
          JSON.stringify(choice.officer) +
          ';f.elements.signer.value=' +
          signer +
          ';f.elements.stamp.value=' +
          stamp +
          ';f.requestSubmit()',
      );
      await until(
        "document.querySelector('.correspondence input[type=password]')",
      );
      await evaluate(
        "{const field=document.querySelector('.correspondence input[type=password]');field.value=" +
          JSON.stringify(password) +
          ';field.form.requestSubmit()}',
      );
      await until("document.querySelector('dialog[open]')");
      await evaluate(
        "document.querySelector('dialog[open] .primary-action').click()",
      );
      await match('.correspondence tbody', 'BRJ/HR/EC');
      const row = (
        await doc('list', {
          employee,
          code,
          status: 'Issued',
          page: 0,
          search: '',
        })
      ).items[0];
      result = { id: row.id, message: row.reference };
    } else
      result = await doc('issue', {
        ...choice,
        token,
        confirmed: true,
        password,
      });
    const file = result.message.replace(/[^A-Za-z0-9-]/g, '-') + '.pdf',
      path = join(directory, file);
    if (existsSync(path)) renameSync(path, path + '.previous');
    await doc('exportPDF', { id: result.id, draft: false });
    assert.equal(readFileSync(path).subarray(0, 5).toString(), '%PDF-');
    const extracted = execFileSync('pdftotext', [path, '-'], {
      encoding: 'utf8',
    });
    assert.ok(extracted.includes('Fictional Example'));
    assert.ok(extracted.includes(result.message));
    assert.ok(!extracted.includes('Synthetic private note'));
    files[code] = file;
    writeFileSync(join(evidence, file), readFileSync(path));
    const first = await doc('archivePage', { id: result.id, page: 0 });
    if (code === 'CS') assert.ok(first.pages > 1);
    for (let page = 0; page < first.pages; page++) {
      const { image } = page
        ? await doc('archivePage', { id: result.id, page })
        : first;
      writeFileSync(
        join(
          evidence,
          code +
            '-' +
            (page + 1) +
            '.' +
            (image.startsWith('data:image/png') ? 'png' : 'jpg'),
        ),
        Buffer.from(image.split(',')[1], 'base64'),
      );
    }
  }
  await doc('saveDraft', {
    employee,
    version: versions.find((v) => v.code === 'EC' && v.number === 1).id,
    asOf: '2025-01-01',
    recipient: 'Unissued fictional recipient',
    detail: 'Saved recovery fixture',
    leave: null,
    replaces: null,
  });
  writeFileSync(join(evidence, 'samples.json'), JSON.stringify(files));
  await nav('Register');
  await nav('Overview');
  await evaluate(
    "Array.from(document.querySelectorAll('.correspondence .metric-card')).find(b=>b.textContent.includes('Issued')).click()",
  );
  await match('.correspondence tbody', 'BRJ/HR/CS');
  await capture('phase4-issued-register');
  for (const [tab, name] of [
    ['Templates', 'templates'],
    ['Signatories', 'signatories'],
    ['Letterhead & stamp', 'stamp'],
  ]) {
    await nav(tab);
    await capture('phase4-' + name);
  }
  async function theme(value) {
    await click('Settings');
    await until("document.querySelector('[name=appearance]')");
    await evaluate(
      "document.querySelector('[name=appearance]').value=" +
        JSON.stringify(value) +
        ";document.querySelector('[name=appearance]').form.requestSubmit()",
    );
    await until(
      "document.querySelector('.shell').dataset.theme===" +
        JSON.stringify(value),
    );
  }
  await theme('dark');
  await click('Documents');
  await match('.correspondence h2', 'Document centre');
  await capture('phase4-dark-centre');
  await theme('light');
  await click('Employees');
  await click('Register');
  await match('tbody', 'Fictional Example');
  await click('Fictional Example');
  await match('.identity', 'Fictional Example');
  await evaluate(
    "Array.from(document.querySelectorAll('.personnel-tabs button')).find(b=>b.textContent==='Documents').click()",
  );
  await match('.correspondence tbody', 'BRJ/HR/CS');
  await capture('phase4-employee-history');
};
exports.restored = async ({ evaluate, employee }) => {
  const doc = api(evaluate),
    catalog = await doc('catalog', null);
  assert.equal(catalog.recovery, true);
  assert.equal(catalog.stamps.length, 1);
  const drafts = await doc('list', {
    employee,
    search: '',
    status: 'Draft',
    code: '',
    page: 0,
  });
  assert.equal(
    (await doc('readDraft', drafts.items[0].id)).draft.detail,
    'Saved recovery fixture',
  );
  assert.equal(
    catalog.sequences.filter((s) => s.next === 2 && !s.verified).length,
    4,
  );
  const { items } = await doc('list', {
    employee,
    search: '',
    status: 'Issued',
    code: '',
    page: 0,
  });
  assert.equal(items.length, 4);
  for (const item of items) {
    const file = join(
        directory,
        item.reference.replace(/[^A-Za-z0-9-]/g, '-') + '.pdf',
      ),
      original = readFileSync(file);
    renameSync(file, file + '.before-restore');
    await doc('exportPDF', { id: item.id, draft: false });
    assert.deepEqual(readFileSync(file), original);
  }
};
