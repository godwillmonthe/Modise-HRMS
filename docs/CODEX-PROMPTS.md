# Codex prompts (send individually)
## 1 — Baseline and foundation
Read AGENTS.md, README.md and all docs. Inspect the existing scaffold, do not replace it wholesale. Install dependencies, generate lockfile, run typecheck/tests/build and launch dev app. Fix compatibility and native SQLite issues. Implement versioned migrations, first-run admin authentication, main-process session and IPC guards, idle lock, audit and tested backup/restore. Use fictional data only. Report exact commands and results. Stop for review before phase 2.

## 2 — Employee records
Implement employee domain and migrations per DATABASE.md, CRUD/archive, contract and compensation history, safe attachments and Excel import preview with transactional commit. Add tests and document data dictionary. Do not implement leave or payroll yet. Stop for review.

## 3 — Leave
Ask for confirmed HR policy before enabling accrual. Implement policy configuration, ledger, roster, holidays, approval/reversal and balance reporting with idempotency and overlap tests. Never invent statutory rules. Stop for review.

## 4 — Documents
Implement confirmation template and A4 PDF preview using supplied SVG. Validate optional fields, reference allocation, immutable snapshots and archived PDF hashes. Provision stamp from private local file only after HR authorisation and reauthentication. No signature extraction. Test print layout and reprints. Stop for review.

## 5 — Release
Complete reports, encrypted backup/restore and recovery drill. Harden production CSP, review dependencies and permissions, build NSIS on Windows and test clean install/upgrade offline with fictional data. Document unresolved issues; do not import real data until HR signoff.
