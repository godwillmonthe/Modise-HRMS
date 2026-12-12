# Phase 4.2 review — electronic signatures

The provisional Phase 4.2 baseline passed 94 automated tests and four Windows smoke scenarios. The acceptance check started on `feat/document-generation` and reproduced all 94 test passes.

### Findings from the acceptance check

Official issuance already required the administrator password inside the protected IPC operation. The main process checked the reviewed content and selected assets again inside the immediate SQLite transaction. The same transaction archived the PDF, allocated the unique reference and removed the draft. Export operated on the resulting archive independently.

The provisional review value was a deterministic digest of the reviewed data. It could remain current across a cancelled review or a lock/unlock cycle. The provisional restore procedure enforced annual reference reconciliation, while signing-authority review relied on an operator instruction. These findings prompted the controls documented below.

### What changed

**Final acceptance remediation.** Final review now returns a random, single-use handle valid for 60 seconds. Each issue attempt still requires the administrator password. Session changes and cancellation revoke pending work, including a PDF still being prepared. A new persistent gate blocks both signed and stamp-only issuance after restoration. HR reviews the inventory, corrects obsolete authority, supplies an independent reference and reauthenticates. The confirmation is audited and bound to the latest restore. These changes use the existing schema v6 and dependencies.

**Regression evidence.** The final automated suite passed 106 tests in 11 files. The 12 additional cases exercise expiry, cancellation, lock, logout, concurrent issue and replay, edits during PDF preparation, restoration of original wording after a revision, identical-image stamp substitution, failed reconciliation credentials, restart persistence and successful issuance after reconciliation. Existing tests continue to verify PDF immutability and restoration. The production build passed. Production audit reported zero findings and the full audit reported 11 moderate and one high packaging-toolchain findings.

Previously, HR could configure an officer, use a conventional signature line and explicitly apply a stamp. There was no enrollment action or stored officer signature. The signatory screen now offers local upload, drawing and scan adjustment, version history, controlled preview, replacement and deactivation. The issuance form requires explicit mark selection and officer authorisation. The employee correspondence history reads the archived authorisation data.

Schema v6 adds signatory-owned PNG versions and an issued-document association. The existing PDF and backup pipelines handle the new assets. No package manifest or lockfile change is part of this implementation. Existing template versions retain conventional signing and optional stamp use. HR must approve a new version before using electronic signatures. [Operator guide](ELECTRONIC-SIGNATURES.md) · [Schema](DATABASE.md).

**Final Windows verification.** All four isolated smoke scenarios passed on Windows x64. In the signature scenario the operator cancelled final confirmation, reviewed again and issued the letter. An export to an existing destination failed; retry returned the archived bytes and preserved the sequence. Encrypted restore reinstated a previously withdrawn signature. Reconciling the annual sequence alone still left signed issuance blocked. HR retired the withdrawn version, enrolled a current version, encountered a rejection for the stale inventory, then reviewed the current inventory in Documents and reauthenticated. The next signed, stamped PDF issued successfully. All four earlier PDFs still exported byte for byte. Database reopen persistence was exercised in the automated suite. TypeScript and `git diff --check` passed.

Final acceptance remains with the application owner. For a deployment recovery, HR must have access to an independent record of grants and withdrawals. The application can enforce that HR reviewed an inventory, but the backup cannot establish subsequent changes in real-world authority.

### Implementation inventory

| Area | Files in the implementation inspected |
| --- | --- |
| Migration and storage | `src/main/signature-migration.ts`, `migrations.ts`, `db.ts`, `personnel-files.ts`, `vault.ts` |
| Validation, IPC and archival | `src/shared/signature-image.ts`, `src/shared/documents.ts`, `src/main/signature-image.ts`, `documents.ts`, `document-ipc.ts`, `document-output.ts`, `src/preload/index.ts` |
| User interface | `src/renderer/signature-enrollment.tsx`, `document-settings.tsx`, `document-centre.tsx`, `desktop.css` |
| Regression and evidence collection | `tests/signature-security.test.ts`, `tests/signatures.test.ts`, `tests/personnel.test.ts`, `tests/leave.test.ts`, `scripts/signature-smoke.cjs`, `scripts/smoke.cjs`, `scripts/smoke-window.cjs` |

### Provisional verification record

| Check | Result |
| --- | --- |
| TypeScript and production build | Both passed on Windows. The Vite build reported existing Zod annotation warnings. |
| Automated regression suite | 94 passed in 11 files. Includes the 75 baseline tests, v5 backup compatibility and 18 signature-specific tests. |
| Windows smoke | All four passed with exit code 0 on Windows x64: create, restart, employment correction and electronic signature issuance. |
| Whitespace | `git diff --check` passed. |
| Dependency audits | Production audit returned zero. Full audit reported 11 moderate and one high finding in the packaging toolchain. No dependencies changed. |
| Archive integrity | Four issued letters were re-exported after replacing the signature, then again after encrypted restore. Each export matched its original PDF bytes. The smoke test also compared the archived PDF digest with the exported bytes and the signature hash with the enrollment record. |
| Recovery compatibility | Parameterised restoration tests exercised schemas v1 through v5. Restoring v6 preserved both signature versions, the active association and issued PDFs. Restored reference sequences required reconciliation. |
| Session and authorisation | Credential failures, lock and logout during preview, stale selection, draft protection, required and forbidden marks, immutable assets, failure rollback and audit redaction covered by regression tests. |
| PDF review | Text extraction succeeded for all five PDFs. The employment letters retained the fictional identification type and leading zeros. Mark placement was checked on the rendered A4 pages. The service certificate kept the signature block together on its second page. The unsigned draft displayed its diagonal watermark and a placeholder. |

### Review evidence

The [five sample PDFs](samples/phase42/) use a fictional employee, officer, geometric signature and demonstration stamp. Compare the [signed and stamped letter](samples/phase42/signed-stamped-employment.pdf) with the [unsigned draft](samples/phase42/unsigned-draft.pdf). The [screenshots](screenshots/phase42/) show signatory management, image enrollment, drawing, scan cropping, version history, template requirements, issuance controls, the signed and stamped page and the issued register. The ten screenshots include light appearance at 1366 × 768 and 1920 × 1080 and the restored signatory screen in dark appearance at 1920 × 1080. The archived signed and stamped sample has SHA-256 `518247f3c1d0b86cca94961db341ac6d3faa62b9985047f72f3601840fd66c9a`. Physical touch, stylus and Windows display scaling require hardware review.

| Fictional sample | What to inspect |
| --- | --- |
| [Employment confirmation](samples/phase42/signed-employment.pdf) | Employee identification fields and signature without a stamp |
| [Stamped employment confirmation](samples/phase42/signed-stamped-employment.pdf) | Separate officer signature and company stamp |
| [Salary confirmation](samples/phase42/signed-salary.pdf) | Selectable salary text and signature block |
| [Certificate of service](samples/phase42/signed-service.pdf) | Two-page flow and signatory details on the final page |
| [Draft](samples/phase42/unsigned-draft.pdf) | Watermark and signature placeholder |

### Review gates

Confirm that the long certificate keeps its signature block together, the unsigned draft contains only placeholders and the issued register exports the archived bytes. Exercise real touch and stylus input and a physical printer on target hardware. Obtain company authorisation for production signature assets and templates and verify acceptance by the intended recipients. Review signature reactivation risk when restoring an older backup. Existing installer, endpoint, capacity, recovery and HR policy gates remain open as documented in the [roadmap](ROADMAP.md). Phase 4.5 requires separate approval.
