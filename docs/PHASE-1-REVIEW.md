# Phase 1 architectural review

Branch feat/authentication-foundation started clean at 35d50bd, the line-ending normalization commit following v0.1.0-phase0. Before implementation the eight baseline tests, TypeScript check, production build and create/restart smoke phases passed.

## Delivered changes

| Area | Implementation and files |
| --- | --- |
| Database | src/main/db.ts, migrations.ts and repository.ts provide version checks, pre-upgrade snapshots, an additive transactional migration, Drizzle repositories and parameterized SQLite operations on the main connection. |
| Administrator | src/main/foundation.ts implements single-administrator setup, acknowledgement, sign-in, lock, session generation, persistent throttling, password change, one-time recovery and append-oriented audit writes. |
| Electron | src/main/index.ts, src/preload/index.ts and src/shared/{foundation,schema}.ts bind explicit operations to trusted-frame validation, Zod and main-process authorization. |
| Recovery | src/main/vault.ts implements bounded encrypted manifests, SQLite online snapshots, staged restore, transaction rollback, managed file exchange and restart reconciliation. Main owns folder selection and Windows-protected scheduling. |
| Desktop | src/renderer/main.tsx, workspace.tsx, forms.tsx, style.css, ui/button.tsx and lib/utils.ts implement the public account screens and private workspace. The supplied corporate letterhead is unchanged. |
| Dependencies and build | package.json, package-lock.json, components.json, postcss.config.cjs, tailwind.config.cjs, tsconfig.json and electron.vite.config.ts configure the local component and CSS build. |
| Regression coverage | tests/foundation.test.ts adds database, authentication and recovery cases. scripts/smoke.cjs and scripts/smoke-window.cjs exercise two genuine Electron processes and isolated test state. |
| Operating guidance | README.md and docs/{ARCHITECTURE,DATABASE,SECURITY,ROADMAP,AUTHENTICATION,BACKUP-RECOVERY,DESIGN-SYSTEM,PHASE-1-REVIEW}.md cover the current foundation and release gates. |

Schema version 1 retains the existing employee table and adds users, recovery, throttle, settings, audit, backups and migrations. No default accounts, HR records, stamp or signature were introduced. Employee creation and its audit record commit together. An employee edit command remains a Phase 2 responsibility.

New direct build dependencies are Tailwind 3.4.19, Autoprefixer 10.7.1 and PostCSS 8.5.34. The local shadcn component uses Radix Slot 1.5.3, class-variance-authority 0.7.1, clsx 2.1.1 and tailwind-merge 2.6.2. The existing Electron, Drizzle, Zod, React and native SQLite versions were retained.

## Verification

Clean npm ci and explicit npm run setup:electron succeeded on Windows x64. npm audit reported 11 moderate, one high and zero critical. npm audit --omit=dev reported zero. The remaining high concerns tar in the packaging toolchain. The original Phase 0 assessment in SECURITY.md describes the affected dependency paths.

TypeScript and all 19 automated tests passed. Coverage includes duplicate provisioning, credential hashing, interrupted acknowledgement boundary, incorrect credentials, persistent delay, idle and manual locks, session generations, password change and recovery, consumed codes, settings, audit redaction, version rejection, migration rollback and legacy row preservation. Recovery tests reject incorrect keys, tampering, malformed headers and unsafe manifest paths, exercise interrupted file exchange and prove failed restore preserves the live workspace.

The production renderer, main and preload built successfully. The Windows smoke harness runs the production bundles in an isolated temporary profile. It drives the setup and login forms, acknowledges recovery codes, checks the exact letterhead bytes, visits each module, saves a fictional employee, verifies protected access denial while signed out and locked, unlocks, restarts and signs in again. It creates an encrypted backup through the authorized preload, enrols a Windows-protected schedule and advances the test backup timestamp to exercise the real timer. After creating an additional record, restore requires fresh authentication and produces the original employee set. File-picker responses are supplied by the test harness. The production bridge has no path-override or test channel.

Dashboard capture is generated at out/screenshots/phase1-dashboard.png. The smoke harness monitors renderer requests and unhandled exceptions throughout. Expected protected-handler rejections appear as generic sign-in errors in Electron output.

## Outstanding release work

- Run the signed NSIS install and upgrade paths on a clean target laptop, including migration of a fictional Phase 0 profile.
- Complete a replacement-laptop recovery drill with an external drive, keyboard-only and dark-mode review, physical Windows suspend and lock, and interrupted-power testing.
- Review backup custody, size limits, retention and restoration of old authentication records with HR. Protect the live database, local migration backups and temporary staging with Windows ACLs and disk encryption.
- Reassess the packaging advisories before installer generation. Local administrators can alter the database and audit history.
- Review this implementation before Phase 2. Production data remains outside the review environment.
