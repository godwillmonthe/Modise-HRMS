# Phase 3 architectural review

**Branch** `feat/leave-management` from `v0.3.0-phase2`. The working tree contains Phase 3 for review. The implementation uses fictional test records and the existing Windows x64 dependency set.

## Implementation

| Area | Result |
| --- | --- |
| Configuration | HR-managed types, confirmed effective versions, individual and group assignments, calendar and service-anniversary cycles, contract and status eligibility |
| Working time | Weekly or arbitrary repeating rosters, dated site and employee coverage, explicit date resolutions, verified holiday imports and substitute dates |
| Entitlements | Opening and adjustment entries, accrual, caps, carry and expiry, point-in-time balances, pending quantities and approved future commitments |
| Requests | Draft, submission, counted-date and balance preview, actual officer reference, decision history, linked personnel document, atomic deduction and cancellation reversal |
| HR workspace | Dashboard and employee profile integration, searchable register, month and list calendars, staffing warnings, returns, reports and XLSX export |
| Recovery | Online pre-migration snapshot, transactional schema v3 upgrade, staged migration of legacy backups, restoration of document links, ledger and request history |

Schema v3 adds 15 tables and seeds no policies, holiday values or employee data. Dates use inclusive calendar-day semantics. The ledger stores millionths of a day. Accrual carries exact rational fractions through cumulative rounding. Request days snapshot policy, roster, holidays and organisational context. HR can reconcile past decisions using entry effective dates, UTC creation timestamps and separate officer and actor fields. See [calculations](LEAVE-CALCULATIONS.md) and [configuration](LEAVE-POLICIES.md).

## Verification on Windows

| Check | Evidence |
| --- | --- |
| Baseline | Clean Phase 2 checkout, clean npm install, native setup, typecheck via production build, original 30 tests, two-process smoke |
| Dependencies | No manifest or lockfile changes. Production audit found zero vulnerabilities. Full audit reported 11 moderate and one high in the existing packaging chain. |
| Compilation and tests | TypeScript passed. All 48 Vitest cases passed. Coverage includes the original suite, legacy encrypted backups, v2 migration, exact monthly rounding, annual grants, proration, capped carry, expiry, eligibility, holiday substitution, five- and six-day weeks, repeating rosters, complementary half days, insufficient entitlement, transactional failure, duplicate decisions, filtered results for all six reports and opening import rollback. |
| Production build | electron-vite produced main, preload and renderer bundles. Rollup reported non-fatal annotation warnings inside Zod. |
| Windows desktop | Isolated fictional profile, sign-in, policy and roster assignment, CSV opening preview and commit, monthly accrual, approval, restart, cancellation and restored balance. The final create and restart runs both passed. The transaction XLSX was reopened and checked for its reversal, day units and exclusion of the private note. Smoke uses rendered screens and named preload methods. Native file selectors are substituted with temporary fixture paths. |
| Working tree | `git diff --check` passed. |
| Security | Sign-in required for protected leave operations. Regression smoke checks letterhead, external renderer requests and unhandled process exceptions during the exercised paths. Reports and ordinary calendars omit private reasons. Managed medical evidence retains existing protection. |

For the smoke fixture, a five-day opening plus two monthly periods produced 6.967742 days. Approval of one working day left 5.967742 days. The restarted application retained the approval, and cancellation restored 6.967742 days. Encrypted restoration returned the cancelled request and balance. Those numbers describe a test fixture only.

## Change inventory

| Files | Responsibility |
| --- | --- |
| `src/main/leave-migration.ts`, `db.ts`, `migrations.ts`, `vault.ts` | Schema v3, pre-upgrade snapshot and backup compatibility |
| `src/shared/leave.ts`, `src/shared/schema.ts`, `src/preload/index.ts`, `src/main/index.ts`, `src/main/leave-ipc.ts` | Typed capabilities, validation, authorisation and catch-up scheduling |
| `src/main/leave-store.ts`, `leave-dates.ts`, `leave-accrual.ts`, `leave-requests.ts`, `leave-reports.ts`, `leave-import.ts` | Configuration, ledger, calculations, workflow and projections |
| `src/renderer/leave.tsx`, `leave-controls.tsx`, `workspace.tsx`, `personnel-profile.tsx`, `style.css` | Leave workspace, dashboard, calendar, forms and employee integration |
| `tests/leave.test.ts`, `tests/personnel.test.ts`, `scripts/smoke-window.cjs` | Regression, native workflow and screenshot evidence |
| README and architecture, database, security, roadmap and backup guides | Operational and release documentation |
| `LEAVE-MANAGEMENT.md`, `LEAVE-POLICIES.md`, `LEAVE-CALCULATIONS.md`, `LEAVE-IMPORT.md` and this review | HR procedures, calculation semantics and review findings |

## Screenshots from the Windows smoke profile

[Leave dashboard](screenshots/phase3-dashboard.png) · [Request form](screenshots/phase3-request.png) · [Employee balance](screenshots/phase3-balance.png) · [Calendar and return to work](screenshots/phase3-calendar.png)

## Limits and release decisions

- HR and the applicable legal reviewer must approve Botswana statutory requirements and actual company terms. Confirm rates, applicable groups, grant timing, holidays, unpaid absence, carry, caps, expiry, rounding, cycle boundaries and half-day rules with representative examples.
- The system uses one authenticated HR administrator. An authorising officer or reference records an external decision. No manager signature or independent second-user approval is generated.
- Historical effective-date corrections require HR reconciliation of already posted accrual, carry and expiry. Group assignment captures membership on the effective date. Review subsequent transfers and status changes.
- Performance at production staffing levels, lengthy catch-up after extended offline periods and representative document volumes remain unverified. Requests span up to 366 dates, calendar queries up to 93 days and 1,000 entries, import up to 1,000 rows and export up to 10,000 rows.
- Validate the current 5 MiB attachment and 32 MiB combined storage limits with real-world volume distributions using synthetic files. Time backup and recovery, including database overhead, on target hardware.
- Prior deployment gates remain open: review packaging advisories, sign and verify clean NSIS installation and upgrades, exercise physical Windows lock and suspend, power interruption and replacement-laptop recovery, apply Windows ACLs and disk encryption, and verify protected handling of plaintext reports.
- Architectural and HR review are required before Phase 4.
