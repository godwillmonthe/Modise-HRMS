import React from 'react';
import { labels, type Result } from '../shared/documents';
import { Fields } from './personnel-form';
import { api, pass } from './document-settings';

export function AuthorityReview({catalog, reload}:{catalog:Result; reload:()=>Promise<void>}) {
  return <section>
    <h2>Restored signing authority</h2>
    <p>Compare these records with the current authorisations and withdrawals held outside this backup.
      Use Signatories or Letterhead &amp; stamp to retire obsolete grants or assets. Reopen this review after making changes.</p>
    <h3>Signatories and signature versions</h3>
    {!catalog.signers?.length && <p>No signatories recorded.</p>}
    {catalog.signers?.map(s=><article key={s.id}>
      <h4>{s.name} · {s.title}</h4>
      <p>{s.active?'Active':'Inactive'} · {s.authorised?'Authorised':'Unauthorised'} · {s.start} to {s.end||'open ended'} · {s.allowStamp?'Stamp permitted':'Stamp prohibited'}</p>
      <p>{s.types.map(type=>labels[type]).join(', ')}</p>
      {!catalog.signatures?.some(v=>v.signer===s.id) && <p>No enrolled signature.</p>}
      <ul>{catalog.signatures?.filter(v=>v.signer===s.id).map(v=><li key={v.id}>
        Version {v.version} · {v.active?'Active':'Retired or replaced'} · {v.created.slice(0,10)} · Authorisation reference {v.evidence}
      </li>)}</ul>
    </article>)}
    <h3>Company stamps</h3>
    {!catalog.stamps?.length && <p>No company stamps recorded.</p>}
    <ul>{catalog.stamps?.map(s=><li key={s.id}>{s.name} · version {s.id} · {s.active?'Active':'Retired'}</li>)}</ul>
    <Fields fields={[{key:'reference',label:'Independent authority register or review reference',required:true,hint:'Use a short reference without personal information.'},pass]}
      label="Confirm signing authority" confirm="Confirm that you checked the listed permissions, dates, signatures and stamps against current independent records and retired withdrawn authority?"
      save={async f=>{await api().reconcileAuthority({inventory:catalog.authorityReview!,reference:f.reference,confirmed:true,password:f.password});await reload();}}/>
  </section>;
}
