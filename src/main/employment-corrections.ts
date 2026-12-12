import { createHash } from 'node:crypto';
import type { z } from 'zod';
import * as model from '../shared/personnel';
import { Personnel, reject } from './personnel';

export class EmploymentCorrections {
  constructor(private readonly people: Personnel) {}
  private inspect(input: model.Correction) {
    const db = this.people.raw,
      row = this.people.row(input.employee),
      id = input.employee;
    if (row.archived)
      reject('Restore the archived employee before correcting employment.');
    let previous: model.DataRow = {},
      proposed: model.DataRow = {},
      record: number;
    const name = (field: string, value: string | number | null | undefined) => {
      if (value === null || value === undefined || value === '')
        return 'Unassigned';
      if (field === 'manager')
        return (
          this.people.row(Number(value)).fullName +
          ' · ' +
          this.people.row(Number(value)).employeeNo
        );
      if (model.kinds.some((kind) => kind === field))
        return String(
          db
            .prepare('SELECT name FROM org_units WHERE id=?')
            .pluck()
            .get(value),
        );
      return String(value);
    };
    if (input.kind === 'assignment') {
      record = input.record;
      previous =
        (db
          .prepare(
            'SELECT department,position,site,manager,effective FROM assignments WHERE id=? AND employee=?',
          )
          .get(record, id) as model.DataRow) ??
        reject('Assignment no longer exists.');
      proposed = { ...input.value, effective: previous.effective };
      for (const kind of model.kinds) {
        const unit = input.value[kind];
        if (
          unit !== null &&
          unit !== previous[kind] &&
          !db
            .prepare(
              'SELECT 1 FROM org_units WHERE id=? AND kind=? AND active=1',
            )
            .get(unit, kind)
        )
          reject('Choose an active ' + kind + '.');
      }
      if (input.value.manager !== null) {
        const next = db
          .prepare(
            'SELECT effective FROM assignments WHERE employee=? AND id>? ORDER BY effective,id LIMIT 1',
          )
          .pluck()
          .get(id, record) as string | undefined;
        this.people.validateManager(
          id,
          input.value.manager,
          String(previous.effective || row.commencement),
          next,
          input.value.manager !== previous.manager,
        );
      }
    } else if (input.kind === 'contract') {
      record = input.record ?? 0;
      if (record)
        previous =
          (db
            .prepare(
              'SELECT type,start,expiry,probation FROM contracts WHERE id=? AND employee=?',
            )
            .get(record, id) as model.DataRow) ??
          reject('Contract no longer exists.');
      else if (db.prepare('SELECT 1 FROM contracts WHERE employee=?').get(id))
        reject('Select the existing contract to correct.');
      proposed = { ...input.value };
      const { start, expiry } = input.value;
      if (start < row.commencement || start > this.people.today())
        reject('Contract start must fall from commencement through today.');
      const other = db
        .prepare(
          'SELECT start,expiry FROM contracts WHERE employee=? AND id<>?',
        )
        .all(id, record) as { start: string; expiry: string }[];
      for (const c of other) {
        if (
          c.start === start ||
          (c.start < start && c.expiry && c.expiry >= start) ||
          (c.start > start && expiry && expiry >= c.start)
        )
          reject('Contract dates overlap another employment contract.');
        if (record && c.start < String(previous.start) !== c.start < start)
          reject('The corrected contract cannot cross another recorded start.');
      }
      if (
        record &&
        start !== previous.start &&
        db
          .prepare(
            "SELECT 1 FROM events WHERE employee=? AND effective=? AND action='Contract renewal'",
          )
          .get(id, previous.start)
      )
        reject(
          'This start date is tied to a recorded renewal. Review the underlying renewal before changing its date.',
        );
    } else {
      record = id;
      previous = { employeeNo: row.employeeNo, commencement: row.commencement };
      proposed = {
        employeeNo: input.employeeNo,
        commencement: input.commencement,
      };
      if (
        db
          .prepare(
            'SELECT 1 FROM employees WHERE id<>? AND employee_no=? COLLATE NOCASE',
          )
          .get(id, input.employeeNo)
      )
        reject('Employee number already exists.');
      const first = db
        .prepare(
          "SELECT min(date) FROM (SELECT effective date FROM assignments WHERE employee=? AND effective<>'' UNION ALL SELECT start FROM contracts WHERE employee=? UNION ALL SELECT start FROM pay_rates WHERE employee=?)",
        )
        .pluck()
        .get(id, id, id) as string | null;
      if (
        input.commencement > this.people.today() ||
        (first && input.commencement > first)
      )
        reject(
          'Commencement must be on or before ' +
            (first ?? this.people.today()) +
            '.',
        );
    }
    const changes = Object.keys(proposed)
      .filter((k) => previous[k] !== proposed[k])
      .map((field) => ({
        field,
        before: name(field, previous[field]),
        after: name(field, proposed[field]),
      }));
    if (!changes.length) reject('Change at least one field before reviewing.');
    const dependencies: string[] = [];
    for (const [label, sql] of [
      [
        'Posted leave transactions',
        'SELECT count(*) FROM leave_ledger WHERE employee=?',
      ],
      [
        'Approved leave',
        "SELECT count(*) FROM leave_requests WHERE employee=? AND status='Approved'",
      ],
      [
        'Leave policy assignments',
        'SELECT count(*) FROM leave_assignments WHERE employee=?',
      ],
      [
        'Compensation periods',
        'SELECT count(*) FROM pay_rates WHERE employee=?',
      ],
      [
        'Archived correspondence',
        'SELECT count(*) FROM doc_issued WHERE employee=?',
      ],
    ]) {
      const count = Number(db.prepare(sql).pluck().get(id));
      if (count) dependencies.push(label + ' (' + count + ')');
    }
    const token = createHash('sha256')
      .update(JSON.stringify([input, previous, changes, dependencies]))
      .digest('hex');
    return { previous, proposed, record, changes, dependencies, token };
  }
  preview(input: model.Correction): model.CorrectionReview {
    const { changes, dependencies, token } = this.inspect(input);
    return { changes, dependencies, token };
  }
  commit(value: z.output<typeof model.requests.correct>) {
    const { input } = value,
      db = this.people.raw;
    db.transaction(() => {
      const r = this.inspect(input);
      if (!value.confirmed || r.token !== value.token)
        reject(
          'The record or its dependencies changed. Review the correction again.',
        );
      if (r.dependencies.length && !value.reconciliation.trim())
        reject('Record the reconciliation decision for the linked records.');
      let record = r.record;
      if (input.kind === 'assignment')
        db.prepare(
          'UPDATE assignments SET department=@department,position=@position,site=@site,manager=@manager WHERE id=@record',
        ).run({ ...input.value, record });
      else if (input.kind === 'contract') {
        if (record)
          db.prepare(
            'UPDATE contracts SET type=@type,start=@start,expiry=@expiry,probation=@probation WHERE id=@record',
          ).run({ ...input.value, record });
        else
          record = Number(
            db
              .prepare(
                'INSERT INTO contracts(employee,type,start,expiry,probation) VALUES(@employee,@type,@start,@expiry,@probation)',
              )
              .run({ ...input.value, employee: input.employee })
              .lastInsertRowid,
          );
      } else {
        db.prepare('UPDATE employees SET employee_no=? WHERE id=?').run(
          input.employeeNo,
          input.employee,
        );
        db.prepare('UPDATE personnel SET commencement=? WHERE employee=?').run(
          input.commencement,
          input.employee,
        );
      }
      db.prepare(
        'INSERT INTO employment_revisions(employee,kind,record,previous,proposed,changes,reason,dependencies,reconciliation,actor,created) VALUES(?,?,?,?,?,?,?,?,?,1,?)',
      ).run(
        input.employee,
        input.kind,
        record,
        JSON.stringify(r.previous),
        JSON.stringify(r.proposed),
        JSON.stringify(r.changes),
        input.reason,
        JSON.stringify(r.dependencies),
        value.reconciliation,
        new Date().toISOString(),
      );
      this.people.auth.log(
        'employee.record-corrected',
        'employee',
        'success',
        input.employee,
        1,
      );
    }).immediate();
  }
}
