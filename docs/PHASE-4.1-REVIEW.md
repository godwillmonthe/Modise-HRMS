# Phase 4.1 functional and architectural review

Branch `feat/document-generation` started from the completed Phase 4 commit `15eaa43`. Review uses fictional records in isolated temporary Windows profiles.

## Owner-reported workflow

An administrator registered Fictional Correction (DEMO-C) before creating any departments, positions or sites. From the employee's Employment tab, the administrator opened **Correct Record**, created the missing units inline, selected a reporting manager, reviewed the changes, documented the reconciliation decision for an existing letter and reauthenticated. The employee retained one initial assignment and one lifecycle event. The employment commencement remained 2025-01-01. New initial assignments default their effective date to commencement when the assignment date is omitted. Existing rows, including legacy blank dates, keep their stored dates through a correction.

The administrator then edited personal information to record the fictional Foreign national ID `0007-X-demo`. An existing draft required fresh review. Text extraction from the issued one-page employment confirmation verified both identification fields. The earlier correspondence for the same employee retained its exact archived PDF bytes, SHA-256 hash and employee snapshot. The template and signatory were explicitly approved in the fictional fixture. The approved letterhead asset was used throughout.

## Existing functionality and changes

| Workflow | Finding and corrective implementation |
|---|---|
| Employee information | The existing personal and emergency-contact editors already handled independent updates. Personal editing now accepts Omang, Passport, Foreign national ID and Other identification. Number comparison for duplicate checks is case-insensitive within a type. The stored text retains case and leading zeros. |
| Employment corrections | The former correction only updated number and commencement and recorded a lifecycle event. It now shares the authenticated correction service with assignment and contract corrections. HR selects an existing row, previews differences and dependencies, gives a reason, reauthenticates and confirms. A missing first contract may also be completed. |
| Genuine employment changes | Events remain chronological. The form starts at the current business date and asks HR to choose the event. Range errors include the actual earliest date and today. Renewals must match their contract start. Future-effective employment changes and renewal postings remain deferred. |
| Organisation and reporting | Registration, correction and lifecycle forms use existing guarded master-data creation and paginated employee search. Inline additions select the new unit while preserving the parent form. Manager identifiers stay behind the selector. The service checks for self-reporting, missing or ineligible new managers and cycles across the corrected assignment period. |
| Correspondence | Only EC and SC versions may request identityType and identityNumber. The new EC wording uses employee number, department, position, commencement, contract type and a conditional expiry sentence. Source corrections flag saved drafts and advance their revisions. Issued PDFs keep their original content. |
| Exchange and privacy | Import already mapped identification type and number. Export now supports both as explicit sensitive columns. Neither is selected by default. Audit events omit values, reasons and sensitive payloads. |

## Database and reconciliation decisions

Schema v5 reuses the existing text identification columns. The migration adds employment_revisions, draft invalidation and a separately numbered, unapproved EC template. It preserves previous template approvals, issued records and employee identifiers. An employment correction commits the selected record, previous and proposed values, actor, time, reason, reconciliation note and audit event in one transaction. Employment history exposes the authorised revision summary. Personal edits do not create a second identification-history store.

The review checks for posted leave, approved absences, leave policy assignments, compensation periods and issued correspondence. Screening is deliberately conservative at employee scope. HR must record the resolution or follow-up reference. The application preserves posted ledger entries, pay history and issued letters. It does not independently certify the administrator's reconciliation. Draft flags can also require review when an employee change has no effect on the final wording.

## Verification

| Check | Result |
|---|---|
| npm run typecheck | Passed |
| npm test | 75 passed across nine files, including the 65 Phase 4 regressions |
| npm run build | Passed on Windows x64 |
| npm run smoke | All three Windows runs passed: creation, restart with encrypted restore, and the owner correction workflow. |
| npm audit --omit=dev | Zero reported production vulnerabilities |
| npm audit | 11 moderate and one high development/packaging finding |
| git diff --check | Passed |

Regression checks cover initial and historical assignments, retained dates, invalid contract chronology, the future December 24 event, reporting cycles, linked leave, stale reviews, archive immutability after identity/employment changes, text ID preservation and sensitive exports. Backup tests cover v1–v4 staging into v5 and encrypted round-trip preservation of a v5 correction. The Windows PDF uses the corrected assignment and the correct fixed-term expiry. An expired renewal cannot cause an older open contract to be selected.

## Review evidence

- [Employment tab](screenshots/phase41/phase41-employment.png) and [correction dialog](screenshots/phase41/phase41-correction.png).
- [Dark correction dialog](screenshots/phase41/phase41-correction-dark.png). The fixture exercised the correction flow at 1366×768 and opened the preview and dark dialog at 1920×1080.
- [Reporting manager search](screenshots/phase41/phase41-manager.png) and [inline department creation](screenshots/phase41/phase41-inline-department.png).
- [Identification editing](screenshots/phase41/phase41-identification.png) and [updated confirmation preview](screenshots/phase41/phase41-confirmation-preview.png).
- [Issued fictional employment confirmation PDF](samples/phase41/fictional-employment-confirmation.pdf).

## Acceptance and remaining limits

HR must review the proposed wording and determine when an identification number belongs in a letter. Templates use the current legal name and identification together with employment and contract records at the selected reference date. Historical assignment effective dates stay read-only in the correction form. A change to a contract start tied to an actual renewal requires review of the underlying lifecycle record. Future scheduling would need planned events, activation ordering, conflict detection and posting tests. Physical printing, Windows display scaling, signed deployment, replacement-laptop recovery and the prior Phase 4 production gates remain open. Storage limits and the npm dependency set are unchanged.
