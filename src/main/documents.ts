import { createHash } from 'node:crypto';
import { Personnel, reject } from './personnel';
import * as m from '../shared/documents';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import { sqliteTable, integer, text, blob } from 'drizzle-orm/sqlite-core';
import { days } from '../shared/leave';

const archive = sqliteTable('doc_issued', {
  id: integer('id').primaryKey(),
  pdf: blob('pdf', { mode: 'buffer' }).notNull(),
  hash: text('hash').notNull(),
  reference: text('reference').notNull(),
});
export const digest = (value: Buffer | string) =>
  createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();
export function validateTemplate(code: m.Code, subject: string, body: string) {
  const text = subject + '\n' + body,
    found = new Set<string>();
  const literal = text.replace(/\{\{([A-Za-z]+)\}\}/g, (_, key: string) => {
    if (!m.available(code).includes(key))
      reject('Unsupported placeholder: ' + key);
    found.add(key);
    return '';
  });
  if (/[{}<>]/.test(literal))
    reject('Use plain text and listed placeholders only.');
  for (const key of m.required[code])
    if (!found.has(key)) reject('Required placeholder: ' + key);
  return found;
}
export function documentSpace(raw: Personnel['raw'], incoming: number) {
  const used = Number(
    raw
      .prepare(
        'SELECT (SELECT coalesce(sum(size),0) FROM employee_files)+(SELECT coalesce(sum(length(pdf)),0) FROM doc_issued)+(SELECT coalesce(sum(length(content)),0) FROM doc_stamps)+(SELECT coalesce(sum(length(content)),0) FROM doc_signatures)',
      )
      .pluck()
      .get(),
  );
  if (incoming > 5 * 1024 * 1024 || used + incoming > 32 * 1024 * 1024)
    reject('Document storage limit reached.');
}
const latestStatus =
  '(SELECT action FROM doc_history WHERE document=i.id ORDER BY id DESC LIMIT 1)';
export class Documents {
  constructor(
    readonly people: Personnel,
    readonly letterhead: string,
  ) {}
  get raw() {
    return this.people.raw;
  }
  one<T>(sql: string, ...args: unknown[]) {
    return this.raw.prepare(sql).get(...args) as T | undefined;
  }
  all<T>(sql: string, ...args: unknown[]) {
    return this.raw.prepare(sql).all(...args) as T[];
  }
  run(sql: string, ...args: unknown[]) {
    return this.raw.prepare(sql).run(...args);
  }
  audit(action: string, id: number | null = null) {
    this.people.auth.log(
      'document.' + action,
      'correspondence',
      'success',
      id,
      1,
    );
  }
  version(id: number) {
    return (
      this.one<m.Version>('SELECT * FROM doc_templates WHERE id=?', id) ??
      reject('Unknown template.')
    );
  }
  read(id: number) {
    return (
      this.one<m.Draft>('SELECT * FROM doc_drafts WHERE id=?', id) ??
      reject('Draft is missing or already issued.')
    );
  }
  config() {
    return this.one<{ prefix: string; recovery: number }>(
      'SELECT * FROM doc_config',
    )!;
  }
  pendingAuthorityRestore(): number | undefined {
    if (!this.config().recovery) return undefined;
    const restoration = this.one<{id:number}>("SELECT id FROM audit WHERE action='restore.complete' AND entity='backup' AND outcome='success' ORDER BY id DESC LIMIT 1")?.id ?? 0;
    const confirmed = this.one("SELECT 1 FROM audit WHERE action='document.authority.reconcile' AND entity='correspondence' AND actor=1 AND outcome='success' AND target=? AND id>? LIMIT 1", restoration, restoration);
    return confirmed ? undefined : restoration;
  }
  reconcileAuthority(input: m.Input<'reconcileAuthority'>) {
    const restoration = this.pendingAuthorityRestore();
    if (restoration === undefined || this.catalog().authorityReview !== input.inventory)
      reject('Authority inventory changed. Reopen the review.');
    this.run(`INSERT INTO audit(stamp,actor,action,entity,target,outcome,metadata)
      VALUES(?,1,'document.authority.reconcile','correspondence',?,'success',?)`,now(),restoration,
      JSON.stringify({inventory:input.inventory,reference:input.reference}));
  }
  catalog(): m.Result {
    const result: m.Result = {
      versions: this.all(
        'SELECT * FROM doc_templates ORDER BY code,number DESC',
      ),
      signers: this.all<{ id: number; value: string }>(
        'SELECT * FROM doc_signers ORDER BY id',
      ).map((r) => ({ ...JSON.parse(r.value), id: r.id })),
      signatures: this.all(
        'SELECT id,signer,version,hash,format,width,height,method,confirmed,evidence,actor,created,active FROM doc_signatures ORDER BY signer,version DESC',
      ),
      stamps: this.all(
        'SELECT id,name,hash,active FROM doc_stamps ORDER BY id DESC',
      ),
      sequences: this.all(
        'SELECT * FROM doc_sequences ORDER BY year DESC,code',
      ),
      prefix: this.config().prefix,
      recovery: !!this.config().recovery,
    };
    const restoration = this.pendingAuthorityRestore();
    if (restoration !== undefined)
      result.authorityReview = digest(JSON.stringify([restoration,result.signers,result.signatures,result.stamps]));
    return result;
  }
  saveVersion(v: m.Input<'saveVersion'>) {
    validateTemplate(v.code, v.subject, v.body);
    const stamp = now();
    const id = Number(
      this.run(
        'INSERT INTO doc_templates(code,number,name,description,subject,body,effective,created,creator,modified,modifier,signatureRule,stampRule) SELECT ?,coalesce(max(number),0)+1,?,?,?,?,?,?,1,?,1,?,? FROM doc_templates WHERE code=?',
        v.code,
        v.name,
        v.description,
        v.subject,
        v.body,
        v.effective,
        stamp,
        stamp,
        v.signatureRule ?? 'Forbidden',
        v.stampRule ?? 'Optional',
        v.code,
      ).lastInsertRowid,
    );
    this.audit('template.version', id);
    return { id };
  }
  templateState(id: number, action: 'Approve' | 'Archive') {
    const v = this.version(id);
    if (v.archived) reject('Archived version.');
    validateTemplate(v.code, v.subject, v.body);
    this.run(
      'UPDATE doc_templates SET ' +
        (action === 'Approve' ? 'approved' : 'archived') +
        '=1,modified=?,modifier=1 WHERE id=?',
      now(),
      id,
    );
    this.audit('template.' + action.toLowerCase(), id);
  }
  saveSigner(value: m.Input<'saveSigner'>['value']) {
    const { id, ...fields } = value;
    if (id) {
      const previous = this.one<{ value: string }>(
        'SELECT value FROM doc_signers WHERE id=?',
        id,
      );
      if (previous && previous.value !== JSON.stringify(fields)) {
        const active = this.one<{ id: number }>(
          'SELECT id FROM doc_signatures WHERE signer=? AND active=1',
          id,
        );
        if (active) this.deactivateSignature(active.id);
      }
      if (
        !this.run(
          'UPDATE doc_signers SET value=? WHERE id=?',
          JSON.stringify(fields),
          id,
        ).changes
      )
        reject('Unknown signatory.');
    }
    const key =
      id ??
      Number(
        this.run(
          'INSERT INTO doc_signers(value) VALUES(?)',
          JSON.stringify(fields),
        ).lastInsertRowid,
      );
    this.audit('signatory.save', key);
    return { id: key };
  }
  enrollSignature(
    v: m.Input<'enrollSignature'>,
    png: Buffer,
    width: number,
    height: number,
  ) {
    return this.raw
      .transaction(() => {
        const signer = this.catalog().signers?.find((s) => s.id === v.signer);
        if (!signer?.active || !signer.authorised || !v.confirmed)
          reject('Confirm authorisation for an active signatory.');
        const current = this.one<{ id: number }>(
          'SELECT id FROM doc_signatures WHERE signer=? AND active=1',
          v.signer,
        );
        if ((current?.id ?? null) !== v.previous)
          reject('Signature configuration changed. Reopen enrollment.');
        documentSpace(this.raw, png.length);
        if (current) this.deactivateSignature(current.id);
        const id = Number(
          this.run(
            "INSERT INTO doc_signatures(signer,version,content,hash,format,width,height,method,confirmed,evidence,actor,created,active) SELECT ?,coalesce(max(version),0)+1,?,?,'PNG',?,?,?,1,?,1,?,1 FROM doc_signatures WHERE signer=?",
            v.signer,
            png,
            digest(png),
            width,
            height,
            v.method,
            v.evidence,
            now(),
            v.signer,
          ).lastInsertRowid,
        );
        this.audit(current ? 'signature.replace' : 'signature.enroll', id);
        return { id };
      })
      .immediate();
  }
  deactivateSignature(id: number) {
    if (
      !this.run(
        'UPDATE doc_signatures SET active=0 WHERE id=? AND active=1',
        id,
      ).changes
    )
      reject('Unknown active signature.');
    this.audit('signature.deactivate', id);
  }
  signatureImage(id: number) {
    const s =
      this.one<{
        content: Buffer;
        hash: string;
        signer: number;
        version: number;
        active: number;
      }>(
        'SELECT content,hash,signer,version,active FROM doc_signatures WHERE id=?',
        id,
      ) ?? reject('Unknown signature version.');
    if (digest(s.content) !== s.hash)
      reject('Signature integrity check failed.');
    return s;
  }
  saveStamp(name: string, data: Buffer) {
    documentSpace(this.raw, data.length);
    const id = Number(
      this.run(
        'INSERT INTO doc_stamps(name,hash,content,active,created) VALUES(?,?,?,1,?)',
        name,
        digest(data),
        data,
        now(),
      ).lastInsertRowid,
    );
    this.audit('stamp.import', id);
    return { id };
  }
  sequence(v: m.Input<'sequence'>) {
    const row = this.one<{ next: number }>(
      'SELECT next FROM doc_sequences WHERE code=? AND year=?',
      v.code,
      v.year,
    );
    if (v.next < (row?.next ?? 1)) reject('Sequence cannot move backwards.');
    this.run('UPDATE doc_config SET prefix=?', v.prefix);
    this.run(
      'INSERT INTO doc_sequences VALUES(?,?,?,1) ON CONFLICT(code,year) DO UPDATE SET next=excluded.next,verified=1',
      v.code,
      v.year,
      v.next,
    );
    this.audit('reference.configure');
  }
  saveDraft(v: m.Input<'saveDraft'>) {
    this.people.row(v.employee);
    const template = this.version(v.version);
    if (!template.approved || template.archived || template.effective > v.asOf)
      reject('Choose an approved version effective on the reference date.');
    if (
      v.replaces &&
      !this.one(
        'SELECT 1 FROM doc_issued i WHERE i.id=? AND employee=? AND code=? AND ' +
          latestStatus +
          "='Issued'",
        v.replaces,
        v.employee,
        template.code,
      )
    )
      reject('Replacement must match an active original.');
    if (
      v.leave &&
      !this.one(
        "SELECT 1 FROM leave_requests WHERE id=? AND employee=? AND status='Approved'",
        v.leave,
        v.employee,
      )
    )
      reject('Select approved leave for this employee.');
    if (template.code !== 'LA' && v.leave)
      reject('Leave reference is only available for leave letters.');
    const values = [
      v.employee,
      v.version,
      v.asOf,
      v.recipient,
      v.detail,
      v.leave,
      v.replaces,
      now(),
    ];
    let id = v.id;
    if (id) {
      if (
        !this.run(
          'UPDATE doc_drafts SET employee=?,version=?,asOf=?,recipient=?,detail=?,leave=?,replaces=?,modified=?,sourceChanged=0,revision=revision+1 WHERE id=? AND revision=?',
          ...values,
          id,
          v.revision ?? 0,
        ).changes
      )
        reject('Draft changed. Reopen it.');
    } else
      id = Number(
        this.run(
          'INSERT INTO doc_drafts(employee,version,asOf,recipient,detail,leave,replaces,modified,revision) VALUES(?,?,?,?,?,?,?,?,1)',
          ...values,
        ).lastInsertRowid,
      );
    this.audit('draft.save', id);
    return { id };
  }
  list(v: m.Input<'list'>): m.Result {
    const drafts =
      "SELECT d.id,d.employee,e.full_name name,t.code,d.asOf date,'' reference,'Draft' status FROM doc_drafts d JOIN employees e ON e.id=d.employee JOIN doc_templates t ON t.id=d.version";
    const issued =
      "SELECT i.id,i.employee,json_extract(i.snapshot,'$.fullName') name,i.code,i.date,i.reference," +
      latestStatus +
      ' status FROM doc_issued i';
    const from =
      ' FROM (' +
      (v.status === 'Draft'
        ? drafts
        : v.status === 'All'
          ? drafts + ' UNION ALL ' + issued
          : issued) +
      ") WHERE (@employee IS NULL OR employee=@employee) AND (@code='' OR code=@code) AND (@status='All' OR status=@status) AND (instr(lower(name),lower(@search)) OR instr(lower(reference),lower(@search)))";
    const args = {
      employee: v.employee ?? null,
      code: v.code,
      status: v.status,
      search: v.search,
    };
    return {
      items: this.all(
        'SELECT *' +
          from +
          ' ORDER BY date DESC,id DESC LIMIT 30 OFFSET @offset',
        { ...args, offset: v.page * 30 },
      ),
      total: Number(
        this.raw
          .prepare('SELECT count(*)' + from)
          .pluck()
          .get(args),
      ),
    };
  }
  prepare(id: number, choice?: m.Input<'review'>) {
    const d = this.read(id),
      v = this.version(d.version),
      e = this.people.row(d.employee),
      date = this.people.today();
    if (!v.approved || v.archived || v.effective > d.asOf || d.asOf > date)
      reject('Check template approval and effective dates.');
    const jobAt = (at: string) =>
      this.one<{
        status: string;
        position: string;
        department: string;
        site: string;
      }>(
        `SELECT a.status,p.name position,s.name site,u.name department FROM assignments a LEFT JOIN org_units p ON p.id=a.position LEFT JOIN org_units s ON s.id=a.site LEFT JOIN org_units u ON u.id=a.department WHERE a.employee=? AND a.effective<=? ORDER BY a.effective DESC,a.id DESC LIMIT 1`,
        e.id,
        at,
      );
    const job = jobAt(d.asOf);
    if (!job || !e.commencement || e.commencement > d.asOf)
      reject('Verified employment dates and assignment required.');
    if (
      v.code !== 'CS' &&
      v.code !== 'GC' &&
      (e.archived ||
        !['Active', 'Probation'].includes(job.status) ||
        !['Active', 'Probation'].includes(jobAt(date)?.status ?? ''))
    )
      reject(
        'Use a service certificate or historical correspondence for inactive employment.',
      );
    const latestContract = this.one<{
      type: string;
      start: string;
      expiry: string;
    }>(
      'SELECT type,start,expiry FROM contracts WHERE employee=? AND start<=? ORDER BY start DESC LIMIT 1',
      e.id,
      d.asOf,
    );
    const contract =
      latestContract?.expiry && latestContract.expiry < d.asOf
        ? undefined
        : latestContract;
    const data: Record<string, string> = {
      fullName: e.fullName,
      employeeNumber: e.employeeNo,
      commencement: e.commencement,
      referenceDate: d.asOf,
      ...job,
      contractType: contract?.type ?? '',
      contractStart: contract?.start ?? '',
      contractEnd: contract?.expiry ?? '',
    };
    if (
      v.code === 'CR' &&
      !this.one(
        "SELECT 1 FROM events WHERE employee=? AND action='Contract renewal' AND effective=?",
        e.id,
        contract?.start ?? '',
      )
    )
      reject('Select the date of a recorded contract renewal.');
    if (v.code === 'PC')
      data.confirmationDate =
        this.one<{ effective: string }>(
          "SELECT effective FROM events WHERE employee=? AND action='Probation confirmation' AND effective<=? AND id>coalesce((SELECT max(id) FROM events WHERE employee=? AND action='Re-employment' AND effective<=?),0) ORDER BY effective DESC,id DESC LIMIT 1",
          e.id,
          d.asOf,
          e.id,
          d.asOf,
        )?.effective ?? '';
    if (
      v.code === 'CS' &&
      ['Resigned', 'Terminated', 'Retired'].includes(job.status)
    )
      data.endDate =
        this.one<{ effective: string }>(
          "SELECT effective FROM events WHERE employee=? AND action IN ('Termination','Resignation','Retirement') AND effective<=? ORDER BY effective DESC LIMIT 1",
          e.id,
          d.asOf,
        )?.effective ?? '';
    if (v.code === 'SC' || v.code === 'SA') {
      const pay =
        this.people.asOf(e.id, d.asOf) ??
        reject('No compensation record on the reference date.');
      if (
        v.code === 'SA' &&
        !this.one(
          'SELECT 1 FROM pay_rates WHERE employee=? AND start<?',
          e.id,
          pay.start,
        )
      )
        reject('A prior rate and a recorded adjustment are required.');
      data.basicSalary = pay.currency + ' ' + (pay.basic / 100).toFixed(2);
      data.fixedRemuneration =
        pay.currency + ' ' + (pay.total / 100).toFixed(2);
      data.payStart = pay.start;
    }
    if (v.code === 'LA') {
      const leave =
        this.one<{ name: string; start: string; end: string; units: number }>(
          "SELECT t.name,r.start,r.end,r.units FROM leave_requests r JOIN leave_types t ON t.id=r.type WHERE r.employee=? AND r.id=? AND r.requested<=? AND r.status='Approved'",
          e.id,
          d.leave,
          d.asOf,
        ) ?? reject('Select an approved leave request.');
      Object.assign(data, {
        leaveType: leave.name,
        leaveStart: leave.start,
        leaveEnd: leave.end,
        leaveDays: days(leave.units),
      });
    }
    const keys = validateTemplate(v.code, v.subject, v.body);
    if (keys.has('identityType') || keys.has('identityNumber'))
      Object.assign(
        data,
        this.one(
          'SELECT identityType,identityNumber FROM personnel WHERE employee=?',
          e.id,
        ),
      );
    data.contractExpirySentence = contract?.expiry
      ? ' The recorded contract expiry date is ' + contract.expiry + '.'
      : '';
    if (choice && d.sourceChanged)
      reject(
        'Employee source data changed. Edit and save this draft, then review the refreshed letter.',
      );
    const fields: Record<string, string> = {};
    for (const key of keys) {
      if (!data[key] && key !== 'contractExpirySentence')
        reject(
          key === 'identityType' || key === 'identityNumber'
            ? 'Missing employee identification ' +
                (key === 'identityType' ? 'type' : 'number') +
                '. Complete Personal information before issuing this version.'
            : 'Missing value: ' + key,
        );
      fields[key] = data[key];
    }
    const expand = (s: string) =>
      s.replace(/\{\{([A-Za-z]+)\}\}/g, (_, key: string) => fields[key]);
    const year = Number(date.slice(0, 4)),
      seq = this.one<{ next: number; verified: number }>(
        'SELECT * FROM doc_sequences WHERE code=? AND year=?',
        v.code,
        year,
      ),
      sequence = seq?.next ?? 1;
    const paper: m.Paper = {
      reference: 'DRAFT',
      date,
      subject: expand(v.subject),
      body: [expand(v.body), d.detail].filter(Boolean).join('\n\n'),
      recipient: d.recipient,
      name: '',
      title: '',
      draft: true,
      signatureSpace: v.signatureRule === 'Required',
      stampSpace: v.stampRule === 'Required',
    };
    let stamp: Buffer | undefined, signer: m.Signer | undefined;
    let signature: ReturnType<Documents['signatureImage']> | undefined;
    if (choice) {
      if ((choice.signature || choice.stamp) && this.pendingAuthorityRestore() !== undefined)
        reject('Review restored signing authority before signed or stamped issuance.');
      if (this.config().recovery && !seq?.verified)
        reject('Reconcile this annual sequence after restoration.');
      signer = this.catalog().signers!.find((s) => s.id === choice.signer);
      if (
        !signer ||
        !signer.active ||
        !signer.authorised ||
        !signer.types.includes(v.code) ||
        signer.start > date ||
        (signer.end && signer.end < date)
      )
        reject('Signatory is ineligible for this document.');
      for (const [rule, selected, label] of [
        [v.signatureRule, choice.signature, 'signature'],
        [v.stampRule, choice.stamp, 'stamp'],
      ] as const) {
        if (rule === 'Required' && !selected)
          reject('Select the required ' + label + '.');
        if (rule === 'Forbidden' && selected)
          reject('This template prohibits a ' + label + '.');
      }
      if (choice.signature) {
        signature = this.signatureImage(choice.signature);
        if (!signature.active || signature.signer !== choice.signer)
          reject('Select the active signature belonging to this signatory.');
      }
      paper.signatureSpace = !!choice.signature;
      paper.stampSpace = !!choice.stamp;
      if (choice.stamp) {
        if (!signer.allowStamp)
          reject('Stamp use is not authorised for this signatory.');
        const approvedStamp =
          this.one<{ content: Buffer; hash: string }>(
            'SELECT content,hash FROM doc_stamps WHERE active=1 AND id=?',
            choice.stamp,
          ) ?? reject('Stamp is unavailable.');
        if (digest(approvedStamp.content) !== approvedStamp.hash)
          reject('Stamp integrity check failed.');
        stamp = approvedStamp.content;
      }
      Object.assign(paper, {
        reference: [
          this.config().prefix,
          v.code,
          year,
          String(sequence).padStart(4, '0'),
        ].join('/'),
        name: signer.name,
        title: signer.title,
        draft: false,
      });
    }
    if (
      d.replaces &&
      !this.one(
        'SELECT 1 FROM doc_issued i WHERE id=? AND ' +
          latestStatus +
          "='Issued'",
        d.replaces,
      )
    )
      reject('Original document is no longer eligible for replacement.');
    const snapshot = {
      fullName: e.fullName,
      employeeNumber: e.employeeNo,
      asOf: d.asOf,
      fields,
      leave: d.leave,
      template: v.id,
      templateNumber: v.number,
      signer,
      officer: choice?.officer,
      signature: signature
        ? {
            id: choice?.signature,
            version: signature.version,
            hash: signature.hash,
          }
        : null,
      stampVersion: choice?.stamp ?? null,
      stampHash: stamp ? digest(stamp) : null,
      actor: this.one<{ id: number; name: string; username: string }>(
        'SELECT id,name,username FROM users WHERE id=1',
      ),
      paper,
    };
    const token = digest(
      JSON.stringify([
        d,
        choice
          ? [
              choice.draft,
              choice.signer,
              choice.signature ?? null,
              choice.stamp,
              choice.officer,
            ]
          : null,
        snapshot,
        this.letterhead,
      ]),
    );
    return {
      paper,
      snapshot,
      token,
      stamp,
      signature: signature?.content,
      draft: d,
      template: v,
      year,
      sequence,
    };
  }
  commit(choice: m.Input<'review'>, token: string, pdf: Buffer) {
    return this.raw
      .transaction(() => {
        const p = this.prepare(choice.draft, choice);
        if (p.token !== token)
          reject('Review changed. Preview the document again.');
        if (pdf.subarray(0, 5).toString() !== '%PDF-')
          reject('Invalid PDF output.');
        documentSpace(this.raw, pdf.length);
        const id = Number(
          this.run(
            'INSERT INTO doc_issued(employee,version,code,reference,year,sequence,date,stamp,signer,snapshot,letterhead,hash,pdf,actor,created,replaces,signature) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)',
            p.draft.employee,
            p.template.id,
            p.template.code,
            p.paper.reference,
            p.year,
            p.sequence,
            p.paper.date,
            choice.stamp,
            choice.signer,
            JSON.stringify({ ...p.snapshot, officerConfirmed: true }),
            this.letterhead,
            digest(pdf),
            pdf,
            now(),
            p.draft.replaces,
            choice.signature ?? null,
          ).lastInsertRowid,
        );
        this.run(
          'INSERT INTO doc_sequences VALUES(?,?,?,1) ON CONFLICT(code,year) DO UPDATE SET next=excluded.next',
          p.template.code,
          p.year,
          p.sequence + 1,
        );
        this.event(id, 'Issued', '');
        if (p.draft.replaces)
          this.event(
            p.draft.replaces,
            'Superseded',
            'Replacement ' + p.paper.reference,
          );
        if (choice.signature) this.audit('signature.use', id);
        if (choice.stamp) this.audit('stamp.use', id);
        this.run('DELETE FROM doc_drafts WHERE id=?', p.draft.id);
        return { id, message: p.paper.reference };
      })
      .immediate();
  }
  event(id: number, action: string, reason: string) {
    this.run(
      'INSERT INTO doc_history(document,action,created,actor,reason) VALUES(?,?,?,1,?)',
      id,
      action,
      now(),
      reason,
    );
    this.audit(action.toLowerCase(), id);
  }
  void(id: number, reason: string) {
    if (
      !this.one(
        'SELECT 1 FROM doc_issued i WHERE id=? AND ' +
          latestStatus +
          "='Issued'",
        id,
      )
    )
      reject('Only issued correspondence can be voided.');
    this.event(id, 'Voided', reason);
  }
  bytes(id: number) {
    const row =
      drizzle(this.raw)
        .select({
          pdf: archive.pdf,
          hash: archive.hash,
          reference: archive.reference,
        })
        .from(archive)
        .where(eq(archive.id, id))
        .get() ?? reject('Unknown document.');
    if (digest(row.pdf) !== row.hash)
      reject('Archived PDF failed its integrity check.');
    return row;
  }
}
