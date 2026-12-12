# Phase 0 security review

## Electronic signatures

Final review creates a random 256-bit in-memory handle bound to the current session and snapshot. Its lifetime is 60 seconds from review, measured with a monotonic clock. The first issue attempt claims it before password verification. A fresh password is required even with a valid handle. Cancellation, another final review or a session transition invalidates it. The main process checks validity again after asynchronous rendering and immediately before the archive transaction. Failed issuance requires a new review.

After restore, signed and stamped issuance requires an audited authority confirmation newer than the latest successful restoration and linked to that restoration. The server computes the inventory digest from ordered signatories, signature versions and stamp records. It checks that digest inside the confirmation transaction following reauthentication. Schema v6 already stores the restore marker and append-oriented audit events needed to enforce this gate across restarts. The same check runs during preparation and at commit. Privileged filesystem access remains an endpoint security concern.

**Official issuance.** The administrator password is checked inside each protected issue request. Signing authority is specific to the reviewed draft revision, employee snapshot, template, officer and approval reference, selected signature and stamp versions, letterhead and proposed official reference. The transaction repeats the checks against current records before writing. The issued PDF and its reference commit together. Reopening an archived letter for export does not grant authority to issue another one.

**Recovery.** Treat the backup as evidence of authority at the snapshot date. Only HR can determine whether permissions were subsequently withdrawn. Reconcile restored grants and mark versions against independent records before confirming that they can be used. Reference-number reconciliation serves a separate purpose. [Recovery procedure](BACKUP-RECOVERY.md).

Enrollment, replacement, secure preview, deactivation and issuance require administrator reauthentication through scoped IPC. The main process verifies the session and mark selection. Signature audit events reference records and omit image bytes. Ordinary draft output uses placeholders. Preview rendering uses the restricted PDF pipeline and local Windows helper. Screenshots, extracted images from exported PDFs and access through a compromised Windows account remain possible. Restrict access to exports, printer queues and the live profile. [Custody and authorisation](ELECTRONIC-SIGNATURES.md).

## Employment record corrections and identification

The main process verifies session, trusted frame and strict correction payload. The review token binds the selected record, previous and proposed values, reason and screened dependencies. The write reauthenticates and rechecks the review inside an immediate transaction. Administrative revisions retain both employment values and the reconciliation decision in the protected database. Ordinary audit events contain the employee key and action. Avoid entering identification or medical information in free-text reasons.

Approved EC and SC versions can request identification. An issued PDF and its restricted historical snapshot retain the explicitly requested values. Export and print these letters only to authorised recipients. Register summaries omit identification. Spreadsheet exports require sensitive-field confirmation.

## Official correspondence

Every document operation verifies the sender, main frame, active administrator session, vault state and Zod input. Sensitive configuration, issuance and void operations reauthenticate. Draft and archive preview stay inside the authenticated workspace. Issuance revalidates the reviewed snapshot and next number after asynchronous PDF rendering. Template substitutions are plain text. Signatory selection and explicit per-letter stamp selection require separate officer confirmation.

PDFs and stamp BLOBs share the existing protected database and backup controls. SHA-256 detects byte changes when checked against the stored digest. An administrator with unrestricted filesystem access can change the database and digest together. Windows disk encryption and restricted filesystem permissions remain required. Exported PDFs and printer spool files need separate physical and Windows controls. Digitally signing and reviewing the packaged native print helper forms part of the installer release gate. [Issuance controls](DOCUMENT-ISSUANCE.md).

Phase 2 adds bounded spreadsheet parsing and transactional document storage. All personnel operations use the exact trusted main frame and an active local administrator session. Native dialogs select paths. File exports use exclusive creation outside the application profile and installation resources. Document bytes never enter the renderer. Medical exports re-check the password. Identity numbers, pay, medical content, spreadsheet rows and filenames are excluded from application audit metadata. The database and exported files still require Windows access controls and disk encryption.

**Historical baseline.** Phase 1 now requires an authenticated main-process administrator session for employee, audit, settings and backup access. The restricted bridge validates operation-specific arguments through Zod and binds requests to the exact trusted main frame. The live SQLite database, migration backups and staging files require restricted filesystem permissions and Windows disk encryption. Audit records are append-oriented through the application. A privileged local user can modify the files. See [Phase 1 review](PHASE-1-REVIEW.md) for current verification and release risks.

Reviewed on 8 December 2026 on Windows x64 with Node 24.13.0. Use fictional records in this preview. Anyone with access to the open application can list and create employees. Authentication, session locking and recovery remain release gates.

## Dependency decisions

The npm registry returned all four proposed versions. Electron requires Node 22.12 or newer for installation. Vitest accepts Vite 6.4 and Node 24. Drizzle accepts better-sqlite3 7 or newer. The lockfile records the tested tree.

| Component | Initial installed | Phase 0 |
| --- | --- | --- |
| Electron | 39.8.10 | 45.6.1 |
| better-sqlite3 | 12.11.1 | 13.2.0 |
| Drizzle ORM | 0.44.7 | 0.45.4 |
| Zod | 3.25.76 | 4.6.7 |
| Vitest | 3.2.7 | 5.1.2 |
| Electron Builder | 26.18.0 | 26.18.1 |
| electron-vite | 4.0.1 | 4.0.1 |
| Vite | 6.4.6 | 6.4.6 |
| tinypool | 1.1.1 | removed |
| extract-zip | 2.0.1 | removed |

The project-level npm configuration disables automatic lifecycle scripts. A clean install with those scripts enabled invoked node-gyp for SQLite despite the included binary. Run `npm run setup:electron` explicitly after `npm ci`. The lockfile pins installation inputs and the smoke test exercises the native driver under the target Electron runtime.

The SQLite table and on-disk data format are unchanged. The existing parameterized Drizzle insert and select and strict employee schema work with the new libraries. Version 13 of better-sqlite3 supplies a Windows x64 Node-API binary inside the npm package. Builder attempted a source rebuild and node-gyp could not locate Visual Studio. Installation now uses Electron's installer and the upstream SQLite binary. Packaging explicitly unpacks the binding. Revisit Builder's native rebuild setting if another native module is added.

## Audit and exposure

The initial report supplied with the task counted 12 moderate, five high and two critical findings, including two production highs. After upgrades, the production audit returned zero. The full audit includes Electron even though npm classifies it as a development dependency. It no longer flags Electron, Drizzle, Zod, Vitest, tinypool or extract-zip.

The full audit reports **11 moderate and one high** including dependent packages. Builder's tar 7.5.24 is the remaining high. Its archive extraction issues can compromise the build account or interrupt builds when processing hostile archives. Builder and node-gyp require tar 7.x. The reported affected range extends through 8.0.1. Both a targeted update and a non-forced audit fix retained 7.5.24.

The moderate findings involve glob ignore matching and minimatch pattern matching and resource consumption through the packaging toolchain. npm proposes a breaking Builder downgrade. The production dependency tree excludes these packages and the app has no archive import or glob-input interface. Build only from trusted inputs on an isolated Windows build machine. Recheck Builder and its dependency ranges before generating a release installer. No overrides or advisory exclusions were added.

## Electron boundary

The renderer runs sandboxed with context isolation and Node integration disabled. The preload exposes three methods for listing employees, adding one employee and reading the original bundled letterhead. Every handler checks the owning WebContents, main frame and exact document URL, then validates the argument tuple with Zod. The main process owns SQLite and the fixed branding path. Employee insert failures return a generic error without query parameters. Application code does not log employee records.

Production loads the bundled HTML. CSP disables connections, child frames, objects, form submission and base URL changes. The session cancels HTTP(S) and WebSocket requests. Development permits the configured loopback Vite origin and its HMR socket. Permission checks and requests, page navigation, redirects and new windows are denied. DevTools are available only with the loopback development server.

## Verification and release gates

The Phase 3 leave IPC checks the trusted main frame and active local administrator, enforces strict argument schemas, and rejects writes during vault operations. Import previews belong to a session generation. Medical evidence remains in the personnel vault with its existing reauthentication requirement for medical exports. Ordinary reports omit reasons, evidence and private notes. Audit metadata omits HR text and document contents. Spreadsheets and live database files require Windows access controls and encrypted storage. [Phase 3 verification](PHASE-3-REVIEW.md).

TypeScript compilation, eight Vitest cases and the electron-vite production build passed. The two-process smoke test uses an isolated temporary user-data directory, opens the built renderer, waits for the original letterhead image to decode, navigates from Dashboard to Employees, registers a fictional employee through the form and verifies the row after a full Electron restart. It checks the renderer for resource loads, network requests and unhandled exceptions and fails on main-process exceptions or rejected promises. This covers the exercised application workflow. System-wide traffic and the signed installer require separate verification.

For a visual review, run `npm run build` and launch `.\node_modules\.bin\electron.cmd . --user-data-dir="$env:TEMP\baroju-visual-check"`. Compare the displayed header with `resources/branding/letterhead-preview.png`, visit each sidebar item, save a uniquely numbered fictional employee and restart with the same profile. Repeat offline. On a clean target machine verify packaged asset and native binding lookup, installer upgrade, database ACLs and disk encryption before release. SQLite stores employee data in plaintext. HR deployment also requires authentication, backup and a tested recovery procedure.
