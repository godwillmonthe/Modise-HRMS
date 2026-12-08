# Product requirements
Goal: one authorised HR administrator manages employees, leave, documents and reports offline on a company Windows laptop. No employee self-service, cloud sync, payroll processing or multi-site networking in v1. Sites are record attributes.

## Workflows and acceptance
- First-run setup: create local administrator, lock after inactivity, authenticate before data access. No default credentials.
- Employee register: create, search, filter, edit, archive; unique employee number; personal, employment, contact and emergency details; contract and compensation history. Excel import with preview, row errors, duplicate detection and transactional commit. Export requires explicit selection and confirmation.
- Employee files: copy approved file types into managed storage with generated IDs; size limits, no execution, safe filenames, hash and metadata; archive rather than delete.
- Leave: configurable types and policies, opening balances, accrual, adjustments, pending/approved/rejected/cancelled requests, overlap validation, roster and holiday calendars, half days if approved. Approved leave only deducts once; cancellation reverses ledger. Show balance as of selected date. HR records approvals, not employee portal.
- Documents: select employee and template; choose recipient, purpose and optional salary, ID and residence; preview unsigned draft; authorised issue allocates reference, snapshots fields and template version, archives PDF. Optional stamp only after reauthentication and approval; no stored signature by default. Reprints preserve original.
- Reports: headcount by site/department/status, leave balances and transactions, expiring contracts, issuance register; CSV/XLSX and printable reports.
- Backup: encrypted portable backup of database, attachments, issued documents and settings; daily when app runs and manual backup; separate company-controlled destination; restore preview and integrity verification. Recovery tested on clean machine.

## Pending HR decisions
Leave entitlement, accrual and rounding, carryover, roster and holidays, employee numbering, existing Excel columns, document approval, retention and backup owner, Windows version and disk encryption. Confirm applicable Botswana labour and data protection requirements before production. No assumptions about statutory entitlements.
