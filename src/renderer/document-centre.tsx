import React, { useEffect, useRef, useState } from 'react';
import { AuthorityReview } from './restored-authority';
import { FileText, FileCheck2, Files } from 'lucide-react';
import * as m from '../shared/documents';
import { Fields, message } from './personnel-form';
import { Button } from './ui/button';
import { useConfirmation } from './ui/confirmation';
import { DocumentSettings, api, options, pass } from './document-settings';

const tabs = [
  'Overview',
  'Create',
  'Register',
  'Templates',
  'Signatories',
  'Letterhead & stamp',
  'Numbering',
];
function Paper({
  id,
  paper,
  choice,
}: {
  id: number;
  paper: m.Paper;
  choice?: m.Input<'review'>;
}) {
  const [index, setIndex] = useState(0),
    [page, setPage] = useState<m.Result>(),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setPage(undefined);
    setError('');
    api()
      .draftPage({ id, page: index, choice })
      .then((r) => {
        if (live) setPage(r);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [id, index, choice]);
  return (
    <section className="draft-preview" aria-label="A4 draft preview">
      <h3>{paper.subject}</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : page?.image ? (
        <>
          <div className="actions">
            <button disabled={!index} onClick={() => setIndex(index - 1)}>
              Previous page
            </button>
            {index + 1} / {page.pages}
            <button
              disabled={index + 1 >= page.pages!}
              onClick={() => setIndex(index + 1)}
            >
              Next page
            </button>
          </div>
          <img
            className="archive-paper"
            src={page.image}
            alt={'Draft page ' + (index + 1) + ' of ' + page.pages}
          />
          <details>
            <summary>Read draft text</summary>
            <p>{paper.recipient}</p>
            <p>{paper.body}</p>
          </details>
        </>
      ) : (
        <p>Preparing A4 preview…</p>
      )}
    </section>
  );
}
function Composer({
  catalog,
  code,
  employee,
  initial,
  replaces,
  done,
  today,
}: {
  catalog: m.Result;
  code: m.Code;
  employee?: number;
  initial?: m.Draft;
  replaces?: number;
  done: (id: number) => void;
  today: string;
}) {
  const [emp, setEmp] = useState(initial?.employee ?? employee ?? 0),
    [list, setList] = useState<{ id: number; name: string }[]>([]),
    [leaves, setLeaves] = useState<{ id: number; name: string }[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    if (!emp || code !== 'LA') return;
    let live = true;
    window.hr.leave
      .register({ employee: emp, status: 'Approved' })
      .then((r) => {
        if (live)
          setLeaves(
            r.rows.map((x) => ({
              id: Number(x.id),
              name: x.leaveType + ' · ' + x.start + ' – ' + x.end,
            })),
          );
      })
      .catch((e) => setError(message(e)));
    return () => {
      live = false;
    };
  }, [emp, code]);
  const versions = (catalog.versions ?? []).filter(
    (v) => v.code === code && v.approved && !v.archived,
  );
  return (
    <section>
      <h2>{m.labels[code]} draft</h2>
      {replaces && <p>Replacement for issued record #{replaces}</p>}
      {error && <p role="alert">{error}</p>}
      {!employee && !initial && (
        <>
          <Fields
            fields={[
              {
                key: 'search',
                label: 'Find employee by name or number',
                required: true,
              },
            ]}
            label="Find employee"
            save={async (f) => {
              const result = await window.hr.personnel.search({
                search: f.search,
              });
              setList(
                result.rows.map((r) => ({
                  id: r.id,
                  name: r.employeeNo + ' · ' + r.fullName,
                })),
              );
              if (!result.rows.length)
                setError(
                  'No current records found. Historical drafts can be started from an archived profile.',
                );
            }}
          />
          <label>
            Employee
            <select
              value={emp || ''}
              onChange={(e) => setEmp(Number(e.target.value))}
            >
              {options(list).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {emp > 0 && <p>Employee record #{emp}</p>}
      {!versions.length ? (
        <p>HR must approve a template version before creating this letter.</p>
      ) : (
        <Fields
          key={(initial?.id ?? 0) + '/' + emp + '/' + leaves.length}
          fields={[
            {
              key: 'version',
              label: 'Approved template version',
              options: options(
                versions.map((v) => ({
                  id: v.id,
                  name: v.name + ' · v' + v.number,
                })),
              ),
              initial: initial?.version ?? versions[0].id,
              required: true,
            },
            {
              key: 'asOf',
              label: 'Employment information as of',
              type: 'date',
              initial: initial?.asOf ?? today,
              required: true,
            },
            {
              key: 'recipient',
              label: 'Recipient and postal address',
              type: 'textarea',
              initial: initial?.recipient,
              required: true,
            },
            ...(code === 'LA'
              ? [
                  {
                    key: 'leave',
                    label: 'Approved leave request',
                    options: options(leaves),
                    initial: initial?.leave,
                    required: true,
                  },
                ]
              : []),
            {
              key: 'detail',
              label: 'Additional approved correspondence text (optional)',
              type: 'textarea',
              initial: initial?.detail,
            },
          ]}
          label="Save draft and preview"
          save={async (f) => {
            if (!emp) throw Error('Select an employee.');
            const result = await api().saveDraft({
              id: initial?.id,
              revision: initial?.revision,
              employee: emp,
              version: Number(f.version),
              asOf: f.asOf,
              recipient: f.recipient,
              detail: f.detail,
              leave: f.leave ? Number(f.leave) : null,
              replaces: initial?.replaces ?? replaces ?? null,
            });
            done(result.id!);
          }}
        />
      )}
    </section>
  );
}
function DraftReview({
  id,
  catalog,
  edit,
  issued,
}: {
  id: number;
  catalog: m.Result;
  edit: () => void;
  issued: (id: number) => void;
}) {
  const handle = useRef(''), generation = useRef(0);
  function invalidate() {
    generation.current++;
    if (handle.current) void api().cancelReview({token:handle.current}).catch(()=>{});
    handle.current='';
  }
  function cancel() {
    invalidate(); setToken(''); setChoice(undefined);
  }
  useEffect(()=>()=>invalidate(),[id]);
  const [selectedSigner,setSelectedSigner]=useState(0),[versionId,setVersionId]=useState(0);
  const template=catalog.versions?.find(v=>v.id===versionId),availableSignatures=(catalog.signatures??[]).filter(s=>s.active&&s.signer===selectedSigner);
  useEffect(()=>{api().readDraft(id).then(r=>setVersionId(r.draft?.version??0)).catch(()=>setVersionId(0));},[id]);
  const [paper, setPaper] = useState<m.Paper>(),
    [choice, setChoice] = useState<m.Input<'review'>>(),
    [token, setToken] = useState(''),
    [feedback, setFeedback] = useState('');
  useEffect(() => {
    api()
      .preview(id)
      .then((r) => {setPaper(r.paper);setFeedback(r.message??"");})
      .catch((e) => setFeedback(message(e)));
  }, [id]);
  return (
    <>
      <section>
        <h2>Draft review</h2>
        <div className="actions">
          <Button onClick={edit}>Edit draft</Button>
          <Button
            variant="secondary"
            onClick={() =>
              api()
                .exportPDF({ id, draft: true })
                .then((r) => setFeedback(r.message ?? 'Export cancelled.'))
                .catch((e) => setFeedback(message(e)))
            }
          >
            Export marked draft
          </Button>
        </div>
        {feedback && <p role="status">{feedback}</p>}
      </section>
      {paper && <Paper id={id} paper={paper} choice={choice} />}
      <section>
        <h2>Authorisation</h2>
        <p>
          Record the officer who authorised this particular letter. Choosing a
          signatory does not establish officer approval.
        </p>
        <p>Template signature · {template?.signatureRule??'…'} | Stamp · {template?.stampRule??'…'}</p>
        {selectedSigner>0&&<p role="status">{availableSignatures.length?'Active signature available · v'+availableSignatures[0].version:'No active signature enrolled'}</p>}
        <div
          onChange={e => {
            const field=e.target;if(field instanceof HTMLSelectElement&&field.name==='signer')setSelectedSigner(Number(field.value));
            cancel();
          }}
        >
          <Fields
            fields={[
              {
                key: 'signer',
                label: 'Authorised signatory',
                options: options(
                  (catalog.signers ?? []).filter(
                    (s) => s.active && s.authorised && (!template||s.types.includes(template.code)) && (!paper || (s.start<=paper.date&&(!s.end||s.end>=paper.date))),
                  ),
                ),
                required: true,
              },
              {key:'signature',label:'Electronic signature for this issuance',required:template?.signatureRule==='Required',options:[{value:'',label:'No signature'},...(template?.signatureRule==='Forbidden'?[]:availableSignatures).map(s=>({value:String(s.id),label:'Apply signature v'+s.version}))]},
              {
                key: 'officer',
                label: 'Actual authorising officer or approval reference',
                required: true,
              },
              {
                key: 'stamp',
                label: 'Stamp for this issuance',required:template?.stampRule==='Required',
                options: [
                  { value: '', label: 'No stamp' },
                  ...(template?.stampRule==='Forbidden'?[]:catalog.stamps ?? [])
                    .filter((s) => s.active)
                    .map((s) => ({
                      value: String(s.id),
                      label: s.name + ' · v' + s.id,
                    })),
                ],
              },
            ]}
            label="Review final issuance"
            save={async (f) => {
              const v = {
                draft: id,
                signer: Number(f.signer),
                officer: f.officer,
                signature:f.signature?Number(f.signature):null,
                stamp: f.stamp ? Number(f.stamp) : null,
              };
              cancel();
              const ticket=generation.current;
              const r = await api().review(v);
              if(ticket!==generation.current){await api().cancelReview({token:r.token!});return;}
              handle.current=r.token!;
              setChoice(v);
              setToken(r.token!);
              setPaper(r.paper);
              setFeedback(r.message ?? '');
            }}
          />
        </div>
        {token && <Button variant="secondary" onClick={cancel}>Cancel issuance review</Button>}
        {token && choice && (
          <Fields
            fields={[pass]}
            label="Issue and archive PDF"
            onCancel={cancel}
            confirm={
              'Confirm officer authorisation and issue ' +
              paper?.reference +
              (choice.signature?' with the selected electronic signature':' unsigned') +
              (choice.stamp ? ' with the selected stamp?' : ' without a stamp?')
            }
            save={async (f) => {
              try {
              const r = await api().issue({
                ...choice,
                confirmed: true,
                password: f.password,
                token,
              });
              issued(r.id!);
              } catch (error) {
                cancel();setFeedback(message(error));throw error;
              }
            }}
          />
        )}
      </section>
    </>
  );
}
export function DocumentCentre({ employee }: { employee?: number }) {
  const [page, setPage] = useState(employee ? 'Register' : 'Overview'),
    [catalog, setCatalog] = useState<m.Result>(),
    [revision, refresh] = useState(0),
    [code, setCode] = useState<m.Code>('EC'),
    [draft, setDraft] = useState<m.Draft>(),
    [id, setId] = useState(0),
    [replace, setReplace] = useState<m.Item>(),
    [feedback, setFeedback] = useState('');
  const [filter, setFilter] = useState<m.Input<'list'>>({
      employee,
      status: 'All',
      code: '',
      search: '',
      page: 0,
    }),
    [rows, setRows] = useState<m.Result>(),
    [counts, setCounts] = useState<number[]>([]),
    [archive, setArchive] = useState<m.Result>(),
    [index, setIndex] = useState(0),
    [item, setItem] = useState<m.Item>(),
    [history, setHistory] = useState<m.Result>();
  const { ask, modal } = useConfirmation();
  const today = new Intl.DateTimeFormat('en-CA').format(new Date());
  async function reload() {
    setCatalog(await api().catalog(null));
    refresh((n) => n + 1);
  }
  useEffect(() => {
    void reload().catch((e) => setFeedback(message(e)));
  }, []);
  useEffect(() => {
    let live = true;
    setRows(undefined);
    api()
      .list(filter)
      .then((r) => {
        if (live) setRows(r);
      })
      .catch((e) => setFeedback(message(e)));
    return () => {
      live = false;
    };
  }, [filter, revision, page]);
  useEffect(() => {
    let live = true;
    if (page === 'Overview')
      Promise.all(
        (['Draft', 'Issued', 'Voided', 'Superseded'] as const).map((status) =>
          api().list({ employee, status, search: '', code: '', page: 0 }),
        ),
      )
        .then((r) => {
          if (live) setCounts(r.map((x) => x.total ?? 0));
        })
        .catch((e) => setFeedback(message(e)));
    return () => {
      live = false;
    };
  }, [page, employee, revision]);
  useEffect(() => {
    if (page !== 'Archive') return;
    let live = true;
    setArchive(undefined);
    Promise.all([api().archivePage({ id, page: index }), api().history(id)])
      .then(([r, h]) => {
        if (live) {
          setArchive(r);
          setHistory(h);
        }
      })
      .catch((e) => setFeedback(message(e)));
    return () => {
      live = false;
    };
  }, [page, id, index, revision]);
  function navigate(p: string) {
    setPage(p);
    setFeedback('');
    setDraft(undefined);
    setReplace(undefined);
    setItem(undefined);
    setArchive(undefined);
  }
  function review(key: number) {
    setId(key);
    setPage('Review');
    refresh((n) => n + 1);
  }
  async function edit(key: number) {
    const r = await api().readDraft(key);
    setDraft(r.draft);
    setCode(catalog!.versions!.find((v) => v.id === r.draft!.version)!.code);
    setPage('Compose');
  }
  function open(row: m.Item) {
    setItem(row);
    setId(row.id);
    setIndex(0);
    setPage(row.status === 'Draft' ? 'Review' : 'Archive');
  }
  const act = (fn: () => Promise<unknown>) =>
    void fn().catch((e) => setFeedback(message(e)));
  const picker = (
    <div className="template-cards">
      {m.codes.map((c) => (
        <button
          key={c}
          onClick={() => {
            setCode(c);
            setDraft(undefined);
            setPage('Compose');
          }}
        >
          <FileText size={18} />
          <strong>{m.labels[c]}</strong>
          <small>
            {c} ·{' '}
            {(catalog?.versions ?? []).some(
              (v) => v.code === c && v.approved && !v.archived,
            )
              ? 'Approved version available'
              : 'Requires HR approval'}
          </small>
        </button>
      ))}
    </div>
  );
  return (
    <div className="correspondence">
      {modal}
      {employee && <h3>Generated HR correspondence</h3>}
      {catalog?.authorityReview && <aside role="status">Restored signing authority requires review before a signature or stamp can be used. <Button onClick={()=>navigate('Authority review')}>Review signing authority</Button></aside>}

      <div className="personnel-tabs">
        {(employee ? ['Register', 'Create'] : tabs).map((t) => (
          <button
            key={t}
            aria-current={page === t ? 'page' : undefined}
            onClick={() => navigate(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {!catalog ? (
        <p>Loading document centre…</p>
      ) : page === 'Authority review' ? (
        <AuthorityReview catalog={catalog} reload={async()=>{await reload();navigate('Overview');}}/>
      ) : page === 'Overview' ? (
        <>
          <section>
            <h2>Document centre</h2>
            <div className="cards">
              {['Draft', 'Issued', 'Voided', 'Superseded'].map((status, i) => (
                <button
                  className="metric-card"
                  key={status}
                  onClick={() => {
                    setFilter({
                      ...filter,
                      status: status as m.Input<'list'>['status'],
                      page: 0,
                    });
                    navigate('Register');
                  }}
                >
                  <span className="metric-label">
                    {i === 1 ? <FileCheck2 size={18} /> : <Files size={18} />}{' '}
                    {status}
                  </span>
                  <b className="metric">{counts[i] ?? '…'}</b>
                </button>
              ))}
            </div>
            <Button onClick={() => navigate('Create')}>Create document</Button>
          </section>
        </>
      ) : page === 'Create' ? (
        <section>
          <h2>Select document type</h2>
          {picker}
        </section>
      ) : page === 'Compose' ? (
        <Composer
          code={code}
          employee={replace?.employee ?? employee}
          initial={draft}
          replaces={replace?.id}
          today={today}
          catalog={catalog}
          done={review}
        />
      ) : page === 'Review' ? (
        <DraftReview
          key={id}
          id={id}
          catalog={catalog}
          edit={() => act(() => edit(id))}
          issued={(key) => {
            setFilter({ ...filter, status: 'Issued', page: 0 });
            navigate('Register');
            refresh((n) => n + 1);
            setFeedback('Issued and archived record #' + key);
          }}
        />
      ) : page === 'Register' ? (
        <section>
          <h2>
            {employee ? 'Correspondence history' : 'Correspondence register'}
          </h2>
          <div className="filters">
            <label>
              Search name or reference
              <input
                type="search"
                value={filter.search}
                onChange={(e) =>
                  setFilter({ ...filter, search: e.target.value, page: 0 })
                }
              />
            </label>
            <label>
              Lifecycle status
              <select
                value={filter.status}
                onChange={(e) =>
                  setFilter({
                    ...filter,
                    status: e.target.value as typeof filter.status,
                    page: 0,
                  })
                }
              >
                {['All', 'Draft', 'Issued', 'Voided', 'Superseded'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Document type
              <select
                value={filter.code}
                onChange={(e) =>
                  setFilter({
                    ...filter,
                    code: e.target.value as m.Code,
                    page: 0,
                  })
                }
              >
                <option value="">All types</option>
                {m.codes.map((c) => (
                  <option key={c} value={c}>
                    {m.labels[c]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <table>
            <thead>
              <tr>
                {[
                  'Employee',
                  'Reference',
                  'Type',
                  'Date',
                  'Status',
                  'Actions',
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows?.items?.map((r) => (
                <tr key={r.status + r.id}>
                  <td>{r.name}</td>
                  <td>{r.reference || 'Unnumbered draft'}</td>
                  <td>{m.labels[r.code]}</td>
                  <td>{r.date}</td>
                  <td>{r.status}</td>
                  <td>
                    <button onClick={() => open(r)}>Open</button>
                    {r.status === 'Draft' && (
                      <button
                        onClick={() =>
                          act(async () => {
                            if (await ask('Delete this draft?')) {
                              await api().deleteDraft(r.id);
                              refresh((n) => n + 1);
                            }
                          })
                        }
                      >
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows ? (
            <p>Loading records…</p>
          ) : (
            !rows.total && <p>No correspondence matches this register.</p>
          )}
          <div className="actions">
            <button
              disabled={!filter.page}
              onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
            >
              Previous
            </button>{' '}
            Page {filter.page + 1}{' '}
            <button
              disabled={(filter.page + 1) * 30 >= (rows?.total ?? 0)}
              onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
            >
              Next
            </button>
          </div>
        </section>
      ) : page === 'Archive' && item ? (
        <>
          <section>
            <h2>
              {item.reference} · {item.status}
            </h2>
            <div className="actions">
              <Button
                onClick={() =>
                  act(async () =>
                    setFeedback(
                      (await api().exportPDF({ id, draft: false })).message ??
                        'Export cancelled.',
                    ),
                  )
                }
              >
                Export original PDF
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  act(async () =>
                    setFeedback((await api().print(id)).message ?? ''),
                  )
                }
              >
                Print archived PDF
              </Button>
              {item.status === 'Issued' && (
                <button
                  onClick={() => {
                    setReplace(item);
                    setCode(item.code);
                    setPage('Compose');
                  }}
                >
                  Create replacement
                </button>
              )}
            </div>
            {history?.authorisation&&<p>Signatory · {history.authorisation.name} | {history.authorisation.signature?'Electronic signature v'+history.authorisation.signature:'Unsigned'} | {history.authorisation.stamp?'Stamp v'+history.authorisation.stamp:'No stamp'}<br/>Officer or authorisation reference · {history.authorisation.officer}</p>}
            {history?.history?.map((h, i) => (
              <p key={i}>
                {h.action} · {h.created} {h.reason}
              </p>
            ))}
            {item.status === 'Issued' && (
              <details>
                <summary>Void issued document</summary>
                <Fields
                  fields={[
                    {
                      key: 'reason',
                      label: 'Reason for voiding',
                      required: true,
                    },
                    pass,
                  ]}
                  label="Void document"
                  confirm="Void this document and retain its original PDF?"
                  save={async (f) => {
                    await api().void({
                      id,
                      reason: f.reason,
                      password: f.password,
                    });
                    setItem({ ...item, status: 'Voided' });
                    refresh((n) => n + 1);
                  }}
                />
              </details>
            )}
          </section>
          {archive?.image ? (
            <>
              <div className="actions">
                <button disabled={!index} onClick={() => setIndex(index - 1)}>
                  Previous page
                </button>
                {index + 1} / {archive.pages}
                <button
                  disabled={index + 1 >= archive.pages!}
                  onClick={() => setIndex(index + 1)}
                >
                  Next page
                </button>
              </div>
              <img
                className="archive-paper"
                src={archive.image}
                alt={'Archived PDF page ' + (index + 1)}
              />
            </>
          ) : (
            <p>Opening archived page…</p>
          )}
        </>
      ) : (
        <DocumentSettings
          key={page}
          tab={page}
          catalog={catalog}
          reload={reload}
          today={today}
        />
      )}
    </div>
  );
}
