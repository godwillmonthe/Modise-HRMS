# Roadmap and release gates

## Phase 4.2 review gate

Review fictional signed and unsigned PDFs, verify signature retirement and byte-identical recovery, and obtain approval for signature custody, template wording and intended recipient acceptance. Exercise touch, pen, physical print and post-restore reconciliation on target hardware. Include retired signature versions in the Phase 4.5 storage workload assessment. [Phase 4.2 review](PHASE-4.2-REVIEW.md).

## Phase 4 review gate

Review the four fictional priority-template PDFs, letterhead proportions, printed A4 output and template wording with HR. Provision authorised officers and a verified stamp only after company approval. Validate reference reconciliation against an older backup and external issuance records. Review shared archive capacity using representative workloads. Signed NSIS installation and upgrade, packaging advisories, replacement-laptop recovery, power interruption, physical lock and suspend, filesystem permissions, disk encryption, accrual load, Botswana statutory checks and HR policy reconciliation remain release gates. [Phase 4 review](PHASE-4-REVIEW.md).

Phase 3 received conditional approval. Phase 3.5 is pending visual and architectural review. Verify keyboard and assistive-technology workflows and native Windows display scaling on the target hardware. Before deployment, obtain written HR and statutory sign-off for configured leave policies, independently reconcile representative rosters, calendar years and opening balances, and measure catch-up performance at expected staffing levels. Add a document storage scalability assessment using representative personnel and leave evidence. Measure the 5 MiB individual limit, 32 MiB combined limit, backup size and restore time. Retain the installer, recovery, endpoint security and HR acceptance gates below. Phase 4 requires separate approval.

Phase 2 received conditional approval. Verify the clean NSIS upgrade, external-drive recovery and HR acceptance of identity, numbering, compensation, attachment limits and export handling.

Phase 1 received conditional approval. Reconcile the packaging-chain advisories, verify NSIS installation and upgrade, and complete a replacement-laptop recovery drill before handling real HR data.
1. Foundation: install, lock dependencies, run starter, fix native ABI and dev CSP, add versioned migrations, secure first-run admin, session/lock, audit, basic backup and restore. Gate: unauthorized IPC rejected; restart persistence; clean restore.
2. Employee records: target schema, CRUD/archive, contracts, compensation, attachments, import preview and reports. Gate: duplicate and invalid data rejected; import atomic; files safe.
3. Leave: obtain HR policy first; ledger, roster, holidays, approvals, adjustments and reversals. Gate: reconciliation, overlapping requests, date boundaries, repeat approvals and cancellation tested.
4. Documents: exact letterhead, template preview, optional fields, PDF issuance, archive, reference sequencing and private stamp provisioning. Gate: visual A4 review, no personal data leakage, reprints identical, no automatic stamping.
5. Production: encrypted external backup, recovery drill, installer upgrade preserving data, offline smoke test, dependency audit, Windows permissions/encryption, HR signoff and training. Gate: all checks pass on target Windows laptop; only then import real data.

No promised dates. Defer payroll, recruitment and attendance integration until v1 acceptance.
