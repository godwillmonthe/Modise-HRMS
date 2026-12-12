# Issuance, correction and recovery

For paperless issuance explicitly select an active signature belonging to the eligible officer, and independently select the stamp if authorised. The main process checks both approved template rules, asset versions and officer authorisation before archival. A changed selection requires fresh review. Every stored signature version counts toward the shared 32 MiB limit. [Electronic signature workflow](ELECTRONIC-SIGNATURES.md).

1. Resume a saved draft. Review its recipient, wording and effective-dated data. Select an eligible signatory, record the actual officer or approval reference, and decide whether the verified authorisation permits the selected stamp.
2. Choose **Review final issuance**. Check the proposed reference and signatory. Confirm officer authorisation and re-enter the administrator password.
3. The main process rechecks the active session, input, data snapshot, template, stamp permissions and next reference. A changed review requires another preview. PDF rendering precedes a short immediate SQLite transaction. That transaction rechecks the review token and commits the immutable PDF, hash, snapshots, audit, lifecycle event, sequence increment and draft removal together.
4. Export or print through the issued register. Re-export always retrieves the original bytes even after employee details change. A void requires a reason and reauthentication. A replacement gets a new reference and links the original as superseded only once replacement issuance succeeds.

### Export retry

If export is cancelled or Windows refuses the destination, open the letter in the issued register and export again to a new local PDF filename. Issuance has already committed. Export reads the original archive and verifies its SHA-256 digest. A cancelled export, a failed write and a subsequent retry all leave the reference sequence untouched.

### Reference reconciliation after restoration

Default references have the form BRJ/HR/EC/2026/0001. Each code and issuance year has its own monotonically increasing sequence. An administrator may configure the prefix and raise the next sequence. Changing the prefix applies to future documents across the organisation.

A restored backup cannot describe letters issued elsewhere after it was taken. Stop issuance on other machines. Preserve the newer installation or backup, external dispatch register, exported PDFs, void records and replacement references. Determine the highest number ever issued for every type and year, including voided and superseded letters. Record any missing historical PDFs and reconcile them outside the restored database. Keep the recovery evidence under restricted access.

Restoration preserves the larger local or restored counter and blocks issuance pending reconciliation. In Documents → Numbering, reauthenticate, select the code and year and set the next number above every known reference. Repeat for each type and year when needed. On a replacement laptop there may be no local high-water mark. If external evidence is incomplete, keep issuance suspended until HR resolves the gap. Avoid operating independent issuing copies.

### Capacity

Issued PDFs, managed personnel attachments and authorised stamps share the 32 MiB aggregate allowance. Each PDF must fit the 5 MiB single-object limit. Template and snapshot metadata also increase database and encrypted backup size. Preserve encrypted copies and monitor capacity before issuing more letters. Do not delete historical PDFs to reclaim references. Representative company workloads, interrupted-backup drills, physical print and reconciliation on a replacement laptop remain deployment gates.
