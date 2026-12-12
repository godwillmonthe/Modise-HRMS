import React, { useState } from 'react';
import * as m from '../shared/documents';
import {SignaturePanel} from './signature-enrollment';
import { Fields, type Field } from './personnel-form';
import { Button } from './ui/button';
export const api = () => window.hr.documents;
export const pass: Field = {
  key: 'password',
  label: 'Re-enter administrator password',
  type: 'password',
  required: true,
};
export const options = (values: { id: number; name: string }[]) => [
  { label: 'Select…', value: '' },
  ...values.map((v) => ({ label: v.name, value: String(v.id) })),
];
export function DocumentSettings({
  tab,
  catalog,
  reload,
  today,
}: {
  tab: string;
  catalog: m.Result;
  reload: () => Promise<void>;
  today: string;
}) {
  const versions = catalog.versions ?? [],
    signers = catalog.signers ?? [],
    stamps = catalog.stamps ?? [];
  const [selected, setSelected] = useState(versions[0]?.id ?? 0),
    [signer, setSigner] = useState(0),
    [body, setBody] = useState(versions[0]?.body ?? '');
  const v = versions.find((x) => x.id === selected),
    s = signers.find((x) => x.id === signer);
  const [brand, setBrand] = useState('');
  React.useEffect(() => {
    if (tab === 'Letterhead & stamp') window.hr.branding().then(setBrand);
  }, [tab]);
  if (tab === 'Templates' && v)
    return (
      <section>
        <h2>Template editor</h2>
        <label>
          Template version
          <select
            value={v.id}
            onChange={(e) => {
              const row = versions.find(
                (x) => x.id === Number(e.target.value),
              )!;
              setSelected(row.id);
              setBody(row.body);
            }}
          >
            {versions.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} · v{row.number} ·{' '}
                {row.archived
                  ? 'Archived'
                  : row.approved
                    ? 'Approved'
                    : 'Requires HR approval'}
              </option>
            ))}
          </select>
        </label>
        <p>{v.description}</p>
        <label>
          Body content
          <textarea
            rows={5}
            maxLength={10000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <label>
          Insert placeholder
          <select
            value=""
            onChange={(e) =>
              setBody((value) => value + ' {{' + e.target.value + '}}')
            }
          >
            <option value="">Choose a field</option>
            {m.available(v.code).map((key) => (
              <option key={key}>{key}</option>
            ))}
          </select>
        </label>
        <Fields
          key={v.id}
          fields={[
            {
              key: 'name',
              label: 'Template name',
              initial: v.name,
              required: true,
            },
            {
              key: 'description',
              label: 'Description',
              initial: v.description,
            },
            {
              key: 'subject',
              label: 'Subject',
              initial: v.subject,
              required: true,
            },
            {
              key: 'effective',
              label: 'Effective date',
              type: 'date',
              initial: today,
              required: true,
            },
            {key:'signatureRule',label:'Electronic signature requirement',options:m.markRules,initial:v.signatureRule},
            {key:'stampRule',label:'Company stamp requirement',options:m.markRules,initial:v.stampRule},
            pass,
          ]}
          label="Save new unapproved version"
          save={async (f) => {
            const result = await api().saveVersion({
              code: v.code,
              name: f.name,
              subject: f.subject,
              description: f.description,
              effective: f.effective,
              signatureRule:f.signatureRule as m.Version['signatureRule'],stampRule:f.stampRule as m.Version['stampRule'],
              body,
              password: f.password,
            });
            await reload();
            setSelected(result.id!);
          }}
        />
        {!v.archived && body === v.body && (
          <>
            <details>
              <summary>Review saved wording for approval</summary><p>Electronic signature · {v.signatureRule} | Stamp · {v.stampRule}</p>
              <h3>{v.subject}</h3>
              <p>{v.body}</p>
            </details>
            <Fields
              key={'approve' + v.id}
              fields={[
                {
                  key: 'action',
                  label: 'Version action',
                  options: v.approved ? ['Archive'] : ['Approve', 'Archive'],
                },
                pass,
              ]}
              label="Apply version decision"
              confirm="Apply this decision to the displayed saved version? Unsaved editor changes are excluded."
              save={async (f) => {
                await api().templateState({
                  id: v.id,
                  action: f.action as 'Approve' | 'Archive',
                  password: f.password,
                });
                await reload();
              }}
            />
          </>
        )}
      </section>
    );
  if (tab === 'Signatories')
    return (
      <section>
        <h2>Authorised signatories</h2>
        <label>
          Signatory record
          <select
            value={signer}
            onChange={(e) => setSigner(Number(e.target.value))}
          >
            <option value={0}>New signatory</option>
            {signers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.title}
              </option>
            ))}
          </select>
        </label>
        {s&&<SignaturePanel key={s.id} signer={s} versions={(catalog.signatures??[]).filter(v=>v.signer===s.id)} reload={reload}/>}
        <Fields
          key={signer}
          fields={[
            {
              key: 'name',
              label: 'Full name',
              initial: s?.name,
              required: true,
            },
            {
              key: 'title',
              label: 'Official designation',
              initial: s?.title,
              required: true,
            },
            { key: 'department', label: 'Department', initial: s?.department },
            {
              key: 'start',
              label: 'Authorised from',
              type: 'date',
              initial: s?.start ?? today,
              required: true,
            },
            {
              key: 'end',
              label: 'Through (optional)',
              type: 'date',
              initial: s?.end,
            },
            {
              key: 'types',
              label: 'Permitted document codes, comma-separated',
              initial: s?.types.join(', '),
              hint: m.codes.join(', '),
              required: true,
            },
            ...(['active', 'authorised', 'allowStamp'] as const).map(
              (key, i) => ({
                key,
                label: [
                  'Active record',
                  'Officer authorisation verified',
                  'Stamp permitted',
                ][i],
                options: ['No', 'Yes'],
                initial: s?.[key] ? 'Yes' : 'No',
              }),
            ),
            pass,
          ]}
          label="Save signatory"
          save={async (f) => {
            const result = await api().saveSigner({
              password: f.password,
              value: {
                id: signer || undefined,
                name: f.name,
                title: f.title,
                department: f.department,
                start: f.start,
                end: f.end,
                types: f.types.split(',').map((x) => x.trim() as m.Code),
                active: f.active === 'Yes',
                authorised: f.authorised === 'Yes',
                allowStamp: f.allowStamp === 'Yes',
              },
            });
            await reload();
            setSigner(result.id!);
          }}
        />
      </section>
    );
  if (tab === 'Letterhead & stamp')
    return (
      <section>
        <h2>Official letterhead and stamp</h2>
        {brand && (
          <img
            className="official-brand"
            src={brand}
            alt="Original Baroju letterhead"
          />
        )}
        <p>
          Import a company-approved transparent PNG. Each import creates a
          separate version. Issuance requires an explicit choice for that
          letter.
        </p>
        <Fields
          fields={[
            { key: 'name', label: 'Stamp version label', required: true },
            pass,
          ]}
          label="Select authorised PNG"
          save={async (f) => {
            await api().importStamp({ name: f.name, password: f.password });
            await reload();
          }}
        />
        {stamps.map((x) => (
          <details key={x.id}>
            <summary>
              {x.name} · v{x.id} · {x.active ? 'Available' : 'Retired'}
            </summary>
            <p>SHA-256 {x.hash}</p>
            {!!x.active && (
              <Fields
                fields={[pass]}
                label="Retire stamp"
                confirm="Retire this version for future issuance?"
                save={async (f) => {
                  await api().retireStamp({ id: x.id, password: f.password });
                  await reload();
                }}
              />
            )}
          </details>
        ))}
      </section>
    );
  return (
    <section>
      <h2>Document reference numbering</h2>
      <p>
        Reconcile the next unused number against the externally issued register
        before confirming a type and year. The prefix applies to future
        documents across all types.
      </p>
      {catalog.recovery && (
        <p role="alert">
          Restored workspace. Each type and year needs reconciliation before
          issuance.
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Type</th>
            <th>Year</th>
            <th>Next sequence</th>
            <th>Verified</th>
          </tr>
        </thead>
        <tbody>
          {catalog.sequences?.map((x) => (
            <tr key={x.code + x.year}>
              <td>{x.code}</td>
              <td>{x.year}</td>
              <td>{x.next}</td>
              <td>{x.verified ? 'Yes' : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Fields
        fields={[
          {
            key: 'prefix',
            label: 'Reference prefix',
            initial: catalog.prefix,
            required: true,
          },
          { key: 'code', label: 'Document type', options: m.codes },
          {
            key: 'year',
            label: 'Year',
            type: 'number',
            initial: today.slice(0, 4),
          },
          {
            key: 'next',
            label: 'Verified next sequence',
            type: 'number',
            required: true,
          },
          pass,
        ]}
        label="Confirm numbering"
        confirm="Confirm that the external reference register has been reconciled?"
        save={async (f) => {
          await api().sequence({
            prefix: f.prefix,
            code: f.code as m.Code,
            year: Number(f.year),
            next: Number(f.next),
            password: f.password,
            confirm: true,
          });
          await reload();
        }}
      />
    </section>
  );
}
