import React, { useEffect, useRef, useState } from 'react';
import * as model from '../shared/personnel';
import {
  Fields,
  assignment,
  orgFields,
  agreement,
  contractFields,
} from './personnel-form';

export type Target = {
  kind: 'assignment' | 'contract' | 'employee';
  record?: model.DataRow;
};
export function CorrectRecord({
  target,
  profile,
  units,
  close,
  saved,
}: {
  target: Target;
  profile: model.Profile;
  units: model.Unit[];
  close: () => void;
  saved: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [review, setReview] = useState<model.CorrectionReview>(),
    [input, setInput] = useState<model.Correction>();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const { row } = profile,
    r = target.record;
  const selected = {
    ...row,
    departmentId: Number(r?.departmentId) || null,
    positionId: Number(r?.positionId) || null,
    siteId: Number(r?.siteId) || null,
    manager: Number(r?.managerId) || null,
    managerName: String(r?.manager ?? ''),
  };
  const fields =
    target.kind === 'assignment'
      ? orgFields(units, selected)
      : target.kind === 'employee'
        ? [
            {
              key: 'employeeNo',
              label: 'Employee number',
              initial: row.employeeNo,
              required: true,
            },
            {
              key: 'commencement',
              label: 'Employment commencement',
              type: 'date',
              initial: row.commencement,
              required: true,
            },
          ]
        : contractFields.map((f) => ({
            ...f,
            initial:
              r?.[
                f.key === 'contractType'
                  ? 'type'
                  : f.key === 'contractStart'
                    ? 'start'
                    : f.key
              ] ?? '',
            required: ['contractType', 'contractStart'].includes(f.key),
          }));
  return (
    <dialog
      className="confirm-dialog correction-dialog"
      aria-labelledby="correction-title"
      ref={ref}
      onCancel={close}
    >
      <h2 id="correction-title">Correct employment record</h2>
      <p>
        {row.fullName} · {row.employeeNo}
      </p>
      {target.kind === 'assignment' && (
        <p>
          {r?.effective ? 'Assignment effective '+r.effective+'.' : 'Assignment effective date unrecorded. Employment commencement: '+(row.commencement||'unrecorded')+'.'} This correction preserves the recorded effective date.
        </p>
      )}
      <div hidden={!!review}>
        <Fields
          fields={[
            ...fields,
            { key: 'reason', label: 'Correction reason', required: true },
          ]}
          label="Review correction"
          save={async (f) => {
            const common = { employee: row.id, reason: f.reason };
            const candidate = model.correction.parse(
              target.kind === 'assignment'
                ? {
                    ...common,
                    kind: 'assignment',
                    record: r!.id,
                    value: assignment(f),
                  }
                : target.kind === 'employee'
                  ? {
                      ...common,
                      kind: 'employee',
                      employeeNo: f.employeeNo,
                      commencement: f.commencement,
                    }
                  : {
                      ...common,
                      kind: 'contract',
                      record: r?.id ?? null,
                      value: agreement(f),
                    },
            );
            setReview(await window.hr.personnel.previewCorrection(candidate));
            setInput(candidate);
          }}
        />
      </div>
      {review && input && (
        <>
          <table>
            <thead>
              <tr>
                <th>Field</th>
                <th>Previous</th>
                <th>Proposed</th>
              </tr>
            </thead>
            <tbody>
              {review.changes.map((c) => (
                <tr key={c.field}>
                  <td>{c.field}</td>
                  <td>{c.before}</td>
                  <td>{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Reason · {input.reason}</p>
          {!!review.dependencies.length && (
            <div role="note">
              <h3>Reconcile linked records</h3>
              <p>
                Check these records and document the reconciliation decision.
                Posted transactions and issued letters retain their original
                values.
              </p>
              <ul>
                {review.dependencies.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          )}
          <Fields
            fields={[
              ...(review.dependencies.length
                ? [
                    {
                      key: 'reconciliation',
                      label: 'Reconciliation decision or follow-up reference',
                      required: true,
                    },
                  ]
                : []),
              {
                key: 'password',
                label: 'Administrator password',
                type: 'password',
                required: true,
              },
            ]}
            label="Confirm and save correction"
            confirm="Apply the reviewed correction and retain the previous values?"
            save={async (f) => {
              await window.hr.personnel.correct({
                input,
                token: review.token,
                password: f.password,
                confirmed: true,
                reconciliation: f.reconciliation ?? '',
              });
              await saved();
              close();
            }}
          />
          <button type="button" onClick={() => setReview(undefined)}>
            Back to editing
          </button>
        </>
      )}
      <button type="button" onClick={close}>
        Close correction
      </button>
    </dialog>
  );
}
export function EmploymentRecords({
  profile,
  open,
}: {
  profile: model.Profile;
  open: (target: Target) => void;
}) {
  return (
    <>
      {(['assignment', 'contract'] as const).map((kind) => (
        <div key={kind}>
          <h3>
            {kind === 'assignment' ? 'Employment assignments' : 'Contracts'}
          </h3>
          <table>
            <thead>
              <tr>
                {(kind === 'assignment'
                  ? [
                      'Effective',
                      'Department',
                      'Position',
                      'Site',
                      'Reporting manager',
                      'Status',
                    ]
                  : ['Start', 'Contract type', 'Expiry', 'Probation end']
                ).map((v) => (
                  <th key={v}>{v}</th>
                ))}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(kind === 'assignment'
                ? profile.assignments
                : profile.contracts
              ).map((r) => (
                <tr key={r.id}>
                  {(kind === 'assignment'
                    ? ['effective', 'department', 'position', 'site', 'manager', 'status']
                    : ['start', 'type', 'expiry', 'probation']
                  ).map((k) => (
                    <td key={k}>
                      {r[k] || 'Unrecorded'}
                    </td>
                  ))}
                  <td>
                    {!profile.row.archived && (
                      <button onClick={() => open({ kind, record: r })}>
                        Correct {kind}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {kind === 'contract' &&
            !profile.contracts.length &&
            !profile.row.archived && (
              <button onClick={() => open({ kind })}>
                Complete missing contract
              </button>
            )}
        </div>
      ))}
    </>
  );
}
