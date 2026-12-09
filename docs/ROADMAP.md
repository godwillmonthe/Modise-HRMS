# Roadmap and release gates

Phase 2 personnel management is under architectural review. Verify the clean NSIS upgrade, external-drive recovery and HR acceptance of identity, numbering, compensation, attachment limits and export handling. Phase 3 requires separate approval and confirmed leave policy.

Phase 1 authentication and secure foundation are under architectural review. Reconcile the packaging-chain advisories, verify NSIS installation and upgrade, and complete a replacement-laptop recovery drill before handling real HR data. The next implementation phase requires approval after this review.
1. Foundation: install, lock dependencies, run starter, fix native ABI and dev CSP, add versioned migrations, secure first-run admin, session/lock, audit, basic backup and restore. Gate: unauthorized IPC rejected; restart persistence; clean restore.
2. Employee records: target schema, CRUD/archive, contracts, compensation, attachments, import preview and reports. Gate: duplicate and invalid data rejected; import atomic; files safe.
3. Leave: obtain HR policy first; ledger, roster, holidays, approvals, adjustments and reversals. Gate: reconciliation, overlapping requests, date boundaries, repeat approvals and cancellation tested.
4. Documents: exact letterhead, template preview, optional fields, PDF issuance, archive, reference sequencing and private stamp provisioning. Gate: visual A4 review, no personal data leakage, reprints identical, no automatic stamping.
5. Production: encrypted external backup, recovery drill, installer upgrade preserving data, offline smoke test, dependency audit, Windows permissions/encryption, HR signoff and training. Gate: all checks pass on target Windows laptop; only then import real data.

No promised dates. Defer payroll, recruitment and attendance integration until v1 acceptance.
