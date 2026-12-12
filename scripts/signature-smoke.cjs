const assert = require('node:assert/strict');
const {
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  renameSync,
} = require('node:fs');
const { resolve, join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const Database = require('better-sqlite3');
module.exports = async ({
  evaluate,
  until,
  capture,
  contents,
  loginForm,
  profile,
  password,
  resize,
}) => {
  const out = resolve('out', 'phase42'),
    letters = profile + '-letters';
  mkdirSync(out, { recursive: true });
  mkdirSync(letters);
  const invoke = (area, key, v) =>
    evaluate('window.hr.' + area + '.' + key + '(' + JSON.stringify(v) + ')');
  const doc = (k, v) => invoke('documents', k, v),
    hr = (k, v) => invoke('personnel', k, v);
  const select = async (selector, value) => {
    const control = 'document.querySelector(' + JSON.stringify(selector) + ')',
      option = JSON.stringify(String(value));
    await until(
      control +
        ' && Array.from(' +
        control +
        '.options).some(o=>o.value===' +
        option +
        ')',
    );
    await evaluate(
      "((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));})(" +
        control +
        ',' +
        option +
        ')',
    );
  };
  const button = async (label, scope = 'document') => {
    const expr =
      'Array.from(' +
      scope +
      ".querySelectorAll('button')).find(b=>b.textContent===" +
      JSON.stringify(label) +
      ')';
    await until(expr);
    await evaluate(expr + '.click()');
  };
  const nav = async (label) => {
    await until("document.querySelector('.correspondence')");
    await button(label, "document.querySelector('.correspondence')");
  };
  const unit = async (kind, name) => {
    await hr('saveMaster', { kind, name });
    return (await hr('masters', null)).units.find((x) => x.name === name).id;
  };
  const employee = await hr('register', {
    employeeNo: 'SYN-42',
    commencement: '2024-01-01',
    personal: {
      firstName: 'Fictional',
      surname: 'Sample',
      identityType: 'Other identification',
      identityNumber: '00042-DEMO',
    },
    assignment: {
      position: await unit('position', 'Example coordinator'),
      department: await unit('department', 'Fictional operations'),
    },
    contract: { type: 'Fixed term', start: '2024-01-01', expiry: '2027-12-31' },
    pay: {
      basic: 123450,
      currency: 'BWP',
      start: '2024-01-01',
      reason: 'Fictional example',
    },
  });
  const { id: signer } = await doc('saveSigner', {
    value: {
      name: 'Avery Example',
      title: 'Fictional authorising officer',
      department: 'Test office',
      active: true,
      authorised: true,
      start: '2024-01-01',
      end: '',
      types: ['EC', 'CS', 'SC'],
      allowStamp: true,
    },
    password,
  });
  const { id: stamp } = await doc('importStamp', {
    name: 'DEMO ONLY',
    password,
  });
  await button('Documents');
  await nav('Signatories');
  await select('.correspondence section > label select', signer);
  await until("document.querySelector('.signature-panel')");
  await capture('phase42-signatories');
  await nav('Add signature');
  await until("document.querySelector('.signature-dialog[open]')");
  await capture('phase42-enrollment');
  const dialog = "document.querySelector('.signature-dialog')";
  const fixture = readFileSync(
    resolve('tests/fixtures/fictional-stamp.png'),
  ).toString('base64');
  await select('.signature-dialog select', 'Scan');
  await evaluate(
    '(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(' +
      JSON.stringify(fixture) +
      "),c=>c.charCodeAt(0))],'fictional-scan.png',{type:'image/png'}));const e=document.querySelector('.signature-dialog input[type=file]');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));})()",
  );
  await until("document.querySelector('.signature-dialog fieldset')");
  await evaluate(
    "document.querySelector('.signature-dialog fieldset input[type=checkbox]').click()",
  );
  await capture('phase42-crop');
  await select('.signature-dialog select', 'Draw');
  await until("document.querySelector('.signature-pad').width===900");
  const rect = await evaluate(
    "(()=>{const r=document.querySelector('.signature-pad').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()",
  );
  // A geometric test mark, independent of any person's handwriting.
  for (const path of [
    [
      [0.17, 0.55],
      [0.3, 0.3],
      [0.43, 0.67],
      [0.56, 0.3],
      [0.69, 0.58],
      [0.8, 0.4],
    ],
    [
      [0.2, 0.8],
      [0.81, 0.8],
    ],
  ]) {
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i];
      await contents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: i ? 'mouseMoved' : 'mousePressed',
        x: rect.x + x * rect.w,
        y: rect.y + y * rect.h,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
    }
    const [x, y] = path.at(-1);
    await contents.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: rect.x + x * rect.w,
      y: rect.y + y * rect.h,
      button: 'left',
      buttons: 0,
    });
  }
  await capture('phase42-draw');
  await evaluate(
    "((f,p)=>{f.elements.consent.checked=true;f.elements.evidence.value='Fictional permission REF-42';f.elements.password.value=p;f.requestSubmit();})(document.querySelector('.signature-dialog form')," +
      JSON.stringify(password) +
      ')',
  );
  await until("!document.querySelector('.signature-dialog')");
  const enrolled = (await doc('catalog', null)).signatures[0];
  assert.equal(enrolled.method, 'Draw');
  const versions = {},
    catalog = await doc('catalog', null);
  for (const code of ['EC', 'SC', 'CS']) {
    const v = catalog.versions.find((x) => x.code === code);
    const result = await doc('saveVersion', {
      code,
      name: v.name + ' · electronic',
      description: 'Fictional approved workflow',
      body: v.body,
      subject: v.subject,
      effective: '2024-01-01',
      signatureRule: 'Required',
      stampRule: 'Optional',
      password,
    });
    versions[code] = result.id;
    await doc('templateState', { id: result.id, action: 'Approve', password });
  }
  // Versions were provisioned through IPC while the centre displayed its earlier catalogue.
  await button('Dashboard');
  await button('Documents');
  await nav('Templates');
  await select('.correspondence section > label select', versions.EC);
  await evaluate(
    "document.querySelector('[name=signatureRule]').scrollIntoView({block:'center'})",
  );
  await capture('phase42-template');
  const records = [];
  for (const [code, label, useStamp] of [
    ['EC', 'signed-employment', false],
    ['EC', 'signed-stamped-employment', true],
    ['SC', 'signed-salary', false],
    ['CS', 'signed-service', false],
  ]) {
    const d = (
      await doc('saveDraft', {
        employee,
        version: versions[code],
        asOf: '2025-06-01',
        recipient: 'Fictional review office',
        detail:
          'Fictional demonstration only.' +
          (code === 'CS'
            ? '\n\n' +
              (
                'Example paragraph for multi-page layout review. '.repeat(12) +
                '\n\n'
              ).repeat(7)
            : ''),
        leave: null,
        replaces: null,
      })
    ).id;
    const choice = {
      draft: d,
      signer,
      officer: 'Fictional authorisation REF-42',
      stamp: useStamp ? stamp : null,
      signature: enrolled.id,
    };
    let issued;
    if (useStamp) {
      await nav('Overview');
      await evaluate(
        "Array.from(document.querySelectorAll('.metric-card')).find(b=>b.textContent.includes('Draft')).click()",
      );
      await until("document.querySelector('.correspondence tbody button')");
      await evaluate(
        "document.querySelector('.correspondence tbody button').click()",
      );
      await until(
        "document.querySelector('.draft-preview img')?.naturalWidth>0",
      );
      await select('[name=signer]', signer);
      await until(
        "document.querySelector('[name=signature]').options.length>1",
      );
      await select('[name=signature]', enrolled.id);
      await select('[name=stamp]', stamp);
      await evaluate(
        "document.querySelector('[name=officer]').value='Fictional authorisation REF-42';document.querySelector('[name=officer]').form.requestSubmit()",
      );
      await until("document.querySelector('.correspondence [name=password]')");
      await evaluate(
        "document.querySelector('[name=signer]').scrollIntoView({block:'center'})",
      );
      await capture('phase42-authorisation');
      await evaluate("((el,p)=>{el.value=p;el.form.requestSubmit()})(document.querySelector('.correspondence [name=password]'),"+JSON.stringify(password)+")");
      await until("document.querySelector('dialog[open] .secondary-action')");
      await evaluate("document.querySelector('dialog[open] .secondary-action').click()");
      await until("!document.querySelector('.correspondence [name=password]')");
      await evaluate("document.querySelector('[name=officer]').form.requestSubmit()");
      await until("document.querySelector('.correspondence [name=password]')");
      await evaluate(
        "((el,p)=>{el.value=p;el.form.requestSubmit()})(document.querySelector('.correspondence [name=password]')," +
          JSON.stringify(password) +
          ')',
      );
      await until("document.querySelector('dialog[open] .primary-action')");
      await evaluate(
        "document.querySelector('dialog[open] .primary-action').click()",
      );
      await until(
        "document.querySelector('.correspondence tbody')?.textContent.includes('0002')",
      );
      const row = (
        await doc('list', {
          employee,
          code,
          status: 'Issued',
          search: '0002',
          page: 0,
        })
      ).items[0];
      issued = { id: row.id, message: row.reference };
    } else {
      if (code === 'EC') {
        await doc('exportPDF', { id: d, draft: true });
        const path = join(letters, 'DRAFT-' + d + '.pdf');
        assert.match(
          execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' }),
          /DRAFT/,
        );
        copyFileSync(path, join(out, 'unsigned-draft.pdf'));
      }
      const review = await doc('review', choice);
      issued = await doc('issue', {
        ...choice,
        token: review.token,
        password,
        confirmed: true,
      });
    }
    await doc('exportPDF', { id: issued.id, draft: false });
    const path = join(letters, issued.message.replace(/\//g, '-') + '.pdf'),
      bytes = readFileSync(path);
    copyFileSync(path, join(out, label + '.pdf'));
    const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
    assert.ok(text.includes('Fictional Sample'));
    if (code === 'EC') assert.ok(text.includes('00042-DEMO'));
    const db = new Database(join(profile, 'database', 'baroju.db'), {
      readonly: true,
    });
    try {
      const row = db
          .prepare('SELECT * FROM doc_issued WHERE id=?')
          .get(issued.id),
        snapshot = JSON.parse(row.snapshot);
      assert.equal(row.signature, enrolled.id);
      assert.equal(snapshot.signature.hash, enrolled.hash);
      assert.equal(row.hash, createHash('sha256').update(bytes).digest('hex'));
      assert.equal(!!snapshot.stampHash, useStamp);
    } finally {
      db.close();
    }
    const page = await doc('archivePage', { id: issued.id, page: 0 });
    if (code === 'CS') assert.ok(page.pages >= 2);
    for (let n = 0; n < page.pages; n++) {
      const image = n
        ? (await doc('archivePage', { id: issued.id, page: n })).image
        : page.image;
      writeFileSync(
        join(out, label + '-' + (n + 1) + '.png'),
        Buffer.from(image.split(',')[1], 'base64'),
      );
    }
    records.push({ id: issued.id, path, bytes, label });
  }
  await nav('Overview');
  await evaluate(
    "Array.from(document.querySelectorAll('.metric-card')).find(b=>b.textContent.includes('Issued')).click()",
  );
  await until(
    "document.querySelectorAll('.correspondence tbody tr').length===4",
  );
  await capture('phase42-issued');
  await evaluate(
    "Array.from(document.querySelectorAll('.correspondence tbody tr')).find(r=>r.textContent.includes('EC/')&&r.textContent.includes('0002')).querySelector('button').click()",
  );
  await until("document.querySelector('.archive-paper')?.naturalWidth>0");
  resize(1920, 1080);
  await evaluate(
    "document.querySelector('.archive-paper').scrollIntoView({block:'start'})",
  );
  await capture('phase42-signed-preview');
  const replacement = await doc('enrollSignature', {
    signer,
    previous: enrolled.id,
    method: 'Upload',
    image: fixture,
    evidence: 'Fictional replacement REF-43',
    confirmed: true,
    password,
  });
  assert.notEqual(replacement.id, enrolled.id);
  await nav('Signatories');
  await select('.correspondence section > label select', signer);
  // Reopen the centre to refresh configuration changed by the harness.
  await button('Dashboard');
  await button('Documents');
  await nav('Signatories');
  await select('.correspondence section > label select', signer);
  await until(
    "document.querySelectorAll('.signature-panel details').length===2",
  );
  await capture('phase42-history');
  const verifyFiles = async (suffix) => {
    for (const r of records) {
      renameSync(r.path, r.path + suffix);
      await doc('exportPDF', { id: r.id, draft: false });
      assert.deepEqual(readFileSync(r.path), r.bytes);
    }
  };
  // The chosen fixture destination already exists. Retrying export uses the archive.
  const countersBeforeRetry=(await doc('catalog',null)).sequences;
  await assert.rejects(doc('exportPDF',{id:records[0].id,draft:false}));
  await verifyFiles('.original');
  assert.deepEqual((await doc('catalog',null)).sequences,countersBeforeRetry);
  await doc('previewSignature', { id: enrolled.id, password });
  await evaluate('window.hr.lock()');
  await until("document.querySelector('h1')?.textContent==='Workspace locked'");
  await assert.rejects(doc('previewSignature', { id: enrolled.id, password }));
  await evaluate(
    "((el,p)=>{el.value=p;el.form.requestSubmit()})(document.querySelector('[name=password]')," +
      JSON.stringify(password) +
      ')',
  );
  await until("document.querySelector('h1')?.textContent==='Dashboard'");
  const passphrase = 'Fictional signature backup';
  assert.equal(
    await evaluate(
      'window.hr.backup(' +
        JSON.stringify({ passphrase, scheduled: false }) +
        ')',
    ),
    true,
  );
  await doc('deactivateSignature', { id: replacement.id, password });
  assert.equal(
    await evaluate(
      'window.hr.restore(' +
        JSON.stringify({ passphrase, current: password }) +
        ')',
    ),
    true,
  );
  await loginForm();
  await verifyFiles('.before-restore');
  const restored = await doc('catalog', null);
  assert.equal(
    restored.signatures.find((s) => s.id === replacement.id).active,
    1,
  );
  assert.equal(
    restored.signatures.find((s) => s.id === enrolled.id).hash,
    enrolled.hash,
  );
  assert.ok(restored.recovery);
  assert.ok(restored.sequences.every((s) => !s.verified));
  await button('Settings');
  await until("document.querySelector('[name=appearance]')");
  await evaluate(
    "const appearance=document.querySelector('[name=appearance]');appearance.value='dark';appearance.form.requestSubmit()",
  );
  await until("document.querySelector('.shell')?.dataset.theme==='dark'");
  await button('Documents');
  await nav('Signatories');
  await select('.correspondence section > label select', signer);
  await until(
    "document.querySelectorAll('.signature-panel details').length===2",
  );
  await evaluate(
    "document.querySelector('.signature-panel').scrollIntoView({block:'center'})",
  );
  await capture('phase42-dark-signatories');
  assert.ok(restored.authorityReview);
  const seq=restored.sequences.find(s=>s.code==='EC');
  await doc('sequence',{code:'EC',year:seq.year,next:seq.next,prefix:restored.prefix,confirm:true,password});
  const fresh=(await doc('saveDraft',{employee,version:versions.EC,asOf:'2025-06-01',recipient:'Example review',detail:'',leave:null,replaces:null})).id;
  const selected={draft:fresh,signer,signature:replacement.id,stamp,officer:'Fictional authority register'};
  await assert.rejects(doc('review',selected),/restored signing authority/);
  // This grant was withdrawn after the backup. Retire it against the independent register.
  await doc('deactivateSignature',{id:replacement.id,password});
  const freshMark=await doc('enrollSignature',{signer,previous:null,method:'Upload',image:fixture,evidence:'Fictional current authority register',confirmed:true,password});
  await assert.rejects(doc('reconcileAuthority',{inventory:restored.authorityReview,reference:'DEMO-42',confirmed:true,password}),/inventory changed/);
  await button('Dashboard'); await button('Documents'); await nav('Review signing authority');
  await until("document.querySelector('.correspondence [name=reference]')");
  await evaluate("((r,p)=>{r.value='DEMO-42';r.form.elements.password.value=p;r.form.requestSubmit()})(document.querySelector('.correspondence [name=reference]'),"+JSON.stringify(password)+")");
  await until("document.querySelector('dialog[open] .primary-action')");
  await evaluate("document.querySelector('dialog[open] .primary-action').click()");
  await until("document.querySelector('.correspondence h2')?.textContent==='Document centre'");
  assert.equal((await doc('catalog',null)).authorityReview,undefined);
  const corrected={...selected,signature:freshMark.id};
  const nextReview=await doc('review',corrected);
  const result=await doc('issue',{...corrected,token:nextReview.token,confirmed:true,password});
  assert.ok(result.id);await verifyFiles('.after-reconciliation');
};
