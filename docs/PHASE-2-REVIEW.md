# Phase 2 architectural review

Branch `feat/employee-management` began clean at `c9e6c0f`, tagged `v0.2.0-phase1`. The Phase 1 baseline passed its 19 tests, build and two-process Windows smoke after allowing more time for scrypt and adding a screenshot fallback. This review uses isolated profiles and fictional employees.

## Implementation inventory

| Area | Files and decisions |
| --- | --- |
| Migration and backup | `src/main/{db,migrations,personnel-migration,vault}.ts` implement schema v2, pre-upgrade snapshots, staged conversion of v1 backups and restored attachment hash checks. Existing IDs, numbers and names survive migration. Missing employment facts remain unknown. |
| Register and history | `src/main/personnel.ts` owns validated, transactional personnel writes, filtered SQL projections and time-zone-aware register metrics. Organisation, contracts, assignments, events, compensation, allowances, emergency contacts, numbering and archival have separate representations. |
| Security boundary | `src/shared/{personnel,schema}.ts`, `src/preload/index.ts`, `src/main/{index,personnel-ipc}.ts` replace the original whole-register bridge with named capabilities. Every personnel call checks the main frame, URL, owning window, authenticated administrator and Zod payload. Async dialogs and file processing recheck session generation. |
| Documents | `src/main/personnel-files.ts` stores UUID-addressed employee document bytes, metadata and integrity hashes in a single SQLite transaction. Medical export requires password verification. The renderer receives metadata only. |
| Spreadsheets | `src/main/sheets.ts` handles bounded workbook inspection, UTF-8 CSV, header mapping, row validation, atomic import and selected-column export. The main process owns the pending preview. |
| Desktop | `src/renderer/{workspace,personnel-register,personnel-profile,personnel-form}.tsx` and `src/renderer/style.css` implement the register, eight profile tabs, organisation and numbering controls, personnel dashboard, document and spreadsheet workflows. |
| Dependencies | `package.json` and `package-lock.json` add read-excel-file 9.3.25, write-excel-file 4.1.1, yauzl 3.4.0 and development types for yauzl. The initially evaluated writer 4.1.9 introduced four moderate production advisories through its archiver. Selecting 4.1.1 removed that dependency path. |
| Verification | `tests/personnel.test.ts`, `scripts/smoke-window.cjs` and `vitest.config.ts` cover personnel behavior, Windows integration and timing variability in cryptographic tests. |
| Operations | README and the architecture, database, security, backup and roadmap documents were updated. EMPLOYEE-MANAGEMENT.md and EMPLOYEE-IMPORT.md describe workflows, date semantics, validation, supported files and export privacy. |

The database stores remuneration in integer minor units. Each dated rate retains its fixed allowance items. Lookup uses an inclusive date interval. Employee archive state is separate from employment status. The original commencement date and the effective date of an assignment can differ. Organisation records can be deactivated while remaining available to historical queries. Banking details were deferred.

## Verification scope

Final Windows verification on 9 December 2026 passed TypeScript, all 30 Vitest tests, the production build, both Electron smoke processes and `git diff --check`. The restart process verified restored attachment bytes by exporting and comparing them with the fixture. It also saved an XLSX template, previewed and committed a CSV row, exported filtered register columns to XLSX and read the workbook back to verify the header and values. Automated tests separately restored a v1 encrypted backup into v2 and forced a failure on the second import row to confirm the transaction rolled back employee and audit writes.

Clean install and explicit Electron setup succeeded on Windows x64. The production audit reported zero vulnerabilities. The full audit reported 11 moderate and one high in the existing packaging chain. The production build includes local renderer assets and the pinned Electron and SQLite stack.

Regression coverage includes v1 row migration, employee registration and editing, numbering, identification conflicts, pagination, organisational units, transfers, renewal, employment transitions, compensation periods, historical lookup, archiving, transactional attachment failure, malformed file rejection, Excel round-trip, formula rejection, duplicate detection, import rollback and export controls. Backup tests cover failed and successful restores with managed document bytes.

The two-process smoke harness uses the normal renderer and preload in an isolated profile. It exercises administrator login, organisation creation, registration, personal editing, search, lifecycle changes, attachment import, lock and unlock, restart, scheduled backup and restore. The harness supplies responses to native file dialogs. The register and profile captures are generated under `out/screenshots/phase2-register.png` and `out/screenshots/phase2-profile.png`.

## Limitations and release gates

- Documents accept PDF, PNG and JPEG. Signatures validate file type. Endpoint malware scanning and safe handling of exported files remain operational responsibilities.
- Managed employee attachments have a 5 MiB individual cap and 32 MiB aggregate cap. The existing 64 MiB backup envelope also covers database overhead and other managed files. Test representative file volumes before deployment.
- Import accepts one worksheet and up to 1,000 data rows. Export is capped at 10,000 matching employees. Exported documents and spreadsheets are plaintext.
- The application retains the single local HR administrator permission model. Windows ACLs and disk encryption remain necessary for live files, snapshots and exported material.
- Signed NSIS installation and upgrades, clean replacement-laptop recovery, physical suspend and screen lock, power interruption, and HR acceptance on target equipment remain release gates. Review the unresolved packaging advisories before building the installer.
- Phase 3 requires separate approval and confirmed HR leave policy.
