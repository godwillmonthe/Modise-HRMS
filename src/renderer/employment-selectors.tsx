import React, { useEffect, useRef, useState } from 'react';
import * as model from '../shared/personnel';
import type { Field } from './personnel-form';

export function UnitPicker({ field }: { field: Field }) {
  const kind = field.key as (typeof model.kinds)[number];
  const [value, setValue] = useState(String(field.initial ?? '')),
    [units, setUnits] = useState<model.Unit[]>(),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const options = units
    ? [
        { value: '', label: 'Unassigned' },
        ...units
          .filter(
            (x) => x.kind === kind && (x.active || String(x.id) === value),
          )
          .map((x) => ({ value: String(x.id), label: x.name })),
      ]
    : (field.options ?? []);
  async function create() {
    if (busy) return;
    setBusy(true);
    try {
      const data = model.master.parse({ kind, name });
      await window.hr.personnel.saveMaster(data);
      const result = await window.hr.personnel.masters(null);
      const unit = result.units.find(
        (x) => x.kind === kind && x.name === data.name,
      );
      if (!unit) throw Error('Refresh organisational records and try again.');
      setUnits(result.units);
      setValue(String(unit.id));
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create record.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <label>
        {field.label} (optional)
        <select
          name={kind}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          {options.map((o) =>
            typeof o === 'string' ? (
              <option key={o}>{o}</option>
            ) : (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ),
          )}
        </select>
      </label>
      <button
        type="button"
        onClick={() => {
          setName('');
          setError('');
          dialog.current?.showModal();
        }}
      >
        Create {kind}
      </button>
      <dialog
        className="confirm-dialog"
        aria-label={'Create ' + kind}
        ref={dialog}
      >
        <h2>Create {kind}</h2>
        <label>
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void create();
              }
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => void create()}
        >
          Create and select
        </button>
      </dialog>
    </div>
  );
}
export function ManagerPicker({ field }: { field: Field }) {
  const [query, setQuery] = useState(''),
    [rows, setRows] = useState<model.Row[]>([]),
    [value, setValue] = useState(String(field.initial ?? '')),
    [chosen, setChosen] = useState(field.hint ?? ''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!query.trim()) {
      setRows([]);
      return;
    }
    const timer = setTimeout(() => {
      window.hr.personnel
        .search({ search: query, size: 10, activity: 'active' })
        .then((r) => {
          if (active) setRows(r.rows.filter((x) => x.id !== field.employee));
        })
        .catch(() => {
          if (active) setError('Employee search failed.');
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, field.employee]);
  return (
    <div>
      <label>
        Search reporting managers
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Employee name or number"
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
      </label>
      <input type="hidden" name="manager" value={value} />
      <span>Reporting manager · {chosen || 'Unassigned'}</span>
      {value && (
        <button
          type="button"
          onClick={() => {
            setValue('');
            setChosen('');
          }}
        >
          Clear manager
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {query && (
        <ul aria-label="Matching employees">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => {
                  setValue(String(r.id));
                  setChosen(r.fullName + ' · ' + r.employeeNo);
                  setQuery('');
                }}
              >
                {r.fullName} · {r.employeeNo} ·{' '}
                {r.position || 'Position unassigned'} · {r.status}
              </button>
            </li>
          ))}
          {!rows.length && <li>No matching active employees</li>}
        </ul>
      )}
    </div>
  );
}
