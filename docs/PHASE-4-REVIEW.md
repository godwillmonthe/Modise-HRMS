# Phase 4 architectural and document-quality review

The document centre on `feat/document-generation` extends the accepted `v0.5.0-phase3.5` baseline at `52ebb56`. All sample people, approvals and the demonstration mark belong to an isolated Windows test profile. Company wording, signatories and stamp provisioning require the owner's review.

## What changed

| Area | Files | Effect |
|---|---|---|
| Schema and repositories | src/main/document-migration.ts, documents.ts, migrations.ts, db.ts | Adds schema v4, draft revisions, eight example template types, version and stamp immutability, historical snapshots, reference allocation and lifecycle events. |
| Application boundary | src/shared/documents.ts, schema.ts, src/preload/index.ts, src/main/document-ipc.ts, index.ts | Named operations validate sender, main frame, payload, session and vault state. Issuance and administrative changes require fresh credentials. |
| Output | src/main/document-output.ts, resources/printing/PdfPages.cs, scripts/build-pdf-host.cjs, scripts/render-letterhead.cjs, resources/branding/letterhead-print.png | Electron generates selectable A4 PDF. The local x64 Windows.Data.Pdf reader provides page images from original bytes. |
| User interface | src/renderer/document-centre.tsx, document-settings.tsx, documents.css, workspace.tsx, main.tsx, personnel-profile.tsx, personnel-form.tsx | Centre, template selector, editor, signatories, stamp settings, employee register links, paper preview and explicit issuance confirmation. |
| Backup and limits | src/main/vault.ts, personnel-files.ts | Includes all Phase 4 tables and checks PDF and stamp hashes, archive limits and restored sequence high-water marks. |
| Build and evidence | package.json, electron-builder.yml, scripts/smoke.cjs, smoke-window.cjs, document-smoke.cjs, tests/documents.test.ts, document-output.test.ts, leave.test.ts, personnel.test.ts, tests/fixtures/fictional-stamp.png | Builds the Windows reader locally, limits packaged output to app bundles and the helper, exercises real PDF issuance and encrypted restore. |
| Operating guides | README.md, docs/ARCHITECTURE.md, DATABASE.md, SECURITY.md, BACKUP-RECOVERY.md, ROADMAP.md, DOCUMENT-GENERATION.md, DOCUMENT-TEMPLATES.md, DOCUMENT-ISSUANCE.md | Covers HR approval, deployment, backup reconciliation, privacy, controls and release gates. |

The package and lockfile dependency sets are unchanged. The helper uses Windows components available on the verification machine. Development requires the x64 .NET Framework compiler, Windows Runtime metadata and Git's pdftotext on PATH for the document smoke checks.

## Verification record

| Windows x64 check | Observed result |
|---|---|
| npm ci and npm run setup:electron | Clean installation and Electron setup passed. |
| npm run typecheck and npm run build | TypeScript, Windows PDF helper and production bundles passed. |
| npm test | 65 tests passed across eight files, including the 51 baseline tests. |
| npm run smoke | Isolated create and restart/restore runs passed with fictional data. |
| npm audit --omit=dev | Zero reported vulnerabilities. |
| npm audit | 11 moderate and one high packaging/development findings. |
| git diff --check | Passed. |

The desktop captures use 1366×768 and 1920×1080 outer window sizes. The client areas measured 1350×703 and 1904×1015 respectively. The dark capture uses the application's saved appearance setting. Physical DPI scaling and printer output remain deployment checks.

The clean baseline passed 51 tests and both Windows smoke phases. Phase 4 automated checks cover approved wording, field restrictions, historical pay and positions, signatory and stamp eligibility, stale reviews, transaction rollback, reference uniqueness, version immutability, corrections, voids, audit redaction, storage limits and legacy encrypted restore. PDF tests use synthetic records.

The four exported review PDFs occupy 650,102 bytes total. Text extraction confirmed the fictional employee and official reference in each file. EC, SC and LA have one page each. CS has two pages. The capacity fixture uses the 165,313-byte EC sample and permits 202 such PDFs in an otherwise empty archive. The next record exceeds 32 MiB. The capacity regression stores sample-sized PDFs until the aggregate ceiling, verifies that the next issuance fails atomically, and checks its draft and reference counter. A real HR database shares the ceiling with personnel files and stamp assets. This test does not establish a retention period or a safe company deployment volume.

The Windows workflow generates four priority letters and a marked draft. It checks text extraction, multiple pages, original-byte export after restore, saved drafts, sequence reconciliation state, signatories and stamp versions. Signed-installer tests and a physical printer are separate gates.

## Review material

- [Employment confirmation](samples/phase4/BRJ-HR-EC-2026-0001.pdf), [salary confirmation](samples/phase4/BRJ-HR-SC-2026-0001.pdf), [leave approval](samples/phase4/BRJ-HR-LA-2026-0001.pdf) and [two-page service certificate](samples/phase4/BRJ-HR-CS-2026-0001.pdf).
- [Document centre at 1366×768](screenshots/phase4/phase4-centre.png), [document centre at 1920×1080](screenshots/phase4/phase4-centre-1920.png), [template selection](screenshots/phase4/phase4-template-selection.png), [employment confirmation form](screenshots/phase4/phase4-create-EC.png), [A4 preview](screenshots/phase4/phase4-a4-preview.png).
- [Salary confirmation form](screenshots/phase4/phase4-create-SC.png), [leave approval form](screenshots/phase4/phase4-create-LA.png), [issued register](screenshots/phase4/phase4-issued-register.png), [template editor](screenshots/phase4/phase4-templates.png).
- [Signatory management](screenshots/phase4/phase4-signatories.png), [stamp configuration](screenshots/phase4/phase4-stamp.png), [employee correspondence history](screenshots/phase4/phase4-employee-history.png), [dark appearance](screenshots/phase4/phase4-dark-centre.png).

## Outstanding gates

HR must approve all wording, designate authorised officers, verify any real transparent stamp and approve letterhead quality. No signature image has been authorised. Print the priority samples on the deployment printer at A4 and actual size. Inspect logo colour, margins, line breaks, signature space, footer, the second page of the service certificate and the fictional mark. Check spool access and retention.

Test the signed NSIS installation and upgrade including helper signing and application-control policy on a representative laptop. Perform replacement-laptop restore, independent reference reconciliation, physical lock and suspend and abrupt power-loss drills. Enforce Windows disk encryption and account/folder permissions. Test document and accrual volumes and complete Botswana statutory and HR policy review. Keep one authoritative issuing installation. The full npm audit retains 11 moderate and one high development/packaging findings. The production audit reported zero.
