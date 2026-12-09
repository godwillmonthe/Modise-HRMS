# Phase 3.5 visual and architectural review

**Baseline** `v0.4.0-phase3`, commit `3ce3f4e`. **Review branch** `feat/ui-ux-refinement`.

The desktop shell uses the original Baroju mark, local Segoe UI and Lucide line icons. Grouped navigation and a fixed header keep lock, account and backup actions accessible. The employee register moves secondary filters behind a disclosure, contains table scrolling and places page size with pagination. The profile combines identity, assignment and status, and uses the effective assignment history to display the manager. All personnel and leave operations use the existing protected bridge.

The main dashboard uses personnel aggregates, leave metrics and filtered requests. Workforce meters show both labels and counts. The leave workspace adds month navigation, return indicators, status-aware metric links, row-level request actions and four balance measures. Two-decimal display and exact reconciliation use the same integer inputs. Read the [design system](DESIGN-SYSTEM.md) for tokens, controls, typography and keyboard behaviour.

## Before and after

| View | Phase 3 baseline | Refined interface |
| --- | --- | --- |
| Dashboard | [Before](screenshots/ui-review/before-phase1-dashboard.png) | [After, 1366 × 768](screenshots/ui-review/ui-dashboard-1366.png) |
| Employee register | [Before](screenshots/ui-review/before-phase2-register.png) | [After, 1366 × 768](screenshots/ui-review/ui-register-1366.png) |
| Employee profile | [Before](screenshots/ui-review/before-phase2-profile.png) | [After](screenshots/ui-review/ui-profile.png) |

The baseline captures use the existing single-employee smoke scenario. The after captures use the opt-in synthetic fixture with additional staff, departments, sites, active and probationary employment and several leave decision states. The screenshots show actual application records. Counts differ between the two fixtures.

## Screenshot index

| Area | Screens |
| --- | --- |
| Authentication | [Sign in](screenshots/ui-review/ui-login.png) |
| Dashboard | [1920 × 1080](screenshots/ui-review/ui-dashboard-1920.png), [dark](screenshots/ui-review/ui-dashboard-dark.png) |
| Personnel | [Register at 1920 × 1080](screenshots/ui-review/ui-register-1920.png), [collapsed rail at simulated 125%](screenshots/ui-review/ui-register-dark-scaled.png), [registration](screenshots/ui-review/ui-registration.png), [compensation](screenshots/ui-review/ui-compensation.png) |
| Leave | [Dashboard](screenshots/ui-review/ui-leave-dashboard.png), [request register](screenshots/ui-review/ui-leave-register.png), [request form](screenshots/ui-review/ui-request.png), [employee balance](screenshots/ui-review/ui-balance.png), [policy configuration](screenshots/ui-review/ui-policy.png) |
| Calendar | [1366 × 768](screenshots/ui-review/ui-calendar-1366.png), [1920 × 1080](screenshots/ui-review/ui-calendar-1920.png) |
| Administration | [Settings](screenshots/ui-review/ui-settings.png), [backup and restore](screenshots/ui-review/ui-backup-dark.png), [audit logs](screenshots/ui-review/ui-audit-dark.png) |

## Files and dependencies

- `src/renderer/dashboard.tsx`, `desktop.css`, `assets.d.ts` and `ui/desktop.tsx` introduce the dashboard, shared presentation, local asset imports, statuses, avatars and precision formatting. `ui/confirmation.tsx` manages modal cancellation and focus.
- `main.tsx`, `workspace.tsx`, `forms.tsx`, `personnel-form.tsx`, `personnel-register.tsx`, `personnel-profile.tsx`, `leave.tsx` and `leave-controls.tsx` integrate the desktop design with the existing workflows.
- `scripts/smoke.cjs`, `scripts/smoke-window.cjs`, `scripts/ui-review.cjs` and `tests/desktop.test.tsx` supply test and review evidence. Production startup has no fixture registration code.
- `package.json` and its lockfile add the exact version `lucide-react@1.89.0`. The npm metadata reports the ISC licence, React 19 compatibility and no runtime dependencies. Icons are bundled locally. Fonts use Windows system resources. Charts use HTML meters.
- README, architecture, design system, roadmap, this review and its screenshot directory document the release.

## Verification scope

The tagged Phase 3 baseline passed 48 tests, its production build and both Windows smoke phases. The refined renderer passed typechecking, the production build and 51 Vitest cases across six files. The three added cases cover exact versus displayed amounts, textual statuses and initials, and business dates including a leap-year boundary. Clean installation and explicit Electron setup succeeded. The full npm audit reports 11 moderate and one high finding in the existing packaging chain. The production audit reports zero.

The Windows smoke uses temporary profiles, synthetic attachments, native-dialog substitutes and the built Electron renderer. It exercises authentication, locking, employee registration and editing, employment and compensation history, document exchange, accrual, approval, cancellation, encrypted restoration and spreadsheet output. Its network and exception monitors cover these exercised application paths. The branding check verifies that the bundled official letterhead remains byte-identical through its existing API.

Both Windows smoke phases passed with the visual review fixture enabled. The baseline application window was 1366 × 768 including Windows chrome. For repeatable after captures, the runner used Electron Chromium viewport emulation, checked the viewport dimensions and PNG pixel dimensions, and asserted that the document itself did not overflow either axis. At the 1366 × 768 viewport the register displayed eight complete employee rows and its pagination footer. The dashboard, register and calendar were also captured at 1920 × 1080. A 1093 × 614 CSS viewport with a 1.25 device scale exercised the collapsed rail in dark mode.

The keyboard checks opened the restore confirmation, verified that focus entered the dialog, dismissed it with Escape and verified focus returned to the initiating button. Pressing Space on the focused sidebar control expanded the collapsed rail. Tests also verified that a balance of 5.967742 days displayed as 5.97 and remained available at full precision. Status labels retain their text in both themes.

## Limitations and release gates

Administrator acceptance and testing with a screen reader, Windows high contrast and native monitor/DPI transitions remain outstanding. Layout evidence at fixed viewport sizes and simulated scaling complements physical laptop verification. The app version shown is the package manifest version. Signed NSIS installation and upgrade, build-chain advisories, replacement-laptop recovery, physical lock and suspend, power interruption, ACLs, disk encryption, document storage capacity, accrual workload, Botswana statutory verification and HR policy reconciliation remain release gates. Phase 4 requires separate approval.
