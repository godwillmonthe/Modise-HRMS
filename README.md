# Baroju HRMS

For an incomplete registration, open the employee's **Employment** tab and choose **Correct Record**. HR can complete the original assignment, create missing organisational records and review the correction before saving. See the [employee guide](docs/EMPLOYEE-MANAGEMENT.md) and [Phase 4.1 review and sample letter](docs/PHASE-4.1-REVIEW.md).

## Official HR correspondence

For paperless issuance, enroll the authorised officer under **Documents → Signatories**, approve a template version permitting electronic signatures and select the signature for each letter. [Signature guide](docs/ELECTRONIC-SIGNATURES.md) · [Phase 4.2 review](docs/PHASE-4.2-REVIEW.md).

Open **Documents** for template approval, signatories, stamp provisioning, drafts and issued correspondence. The Windows development and production builds compile the local PDF page reader using the Microsoft x64 .NET Framework compiler and Windows Runtime metadata. Use `npm run build` before `npm run smoke`. The existing npm installation and Electron setup commands still apply.

See the [document centre guide](docs/DOCUMENT-GENERATION.md), [issuance and reference recovery procedure](docs/DOCUMENT-ISSUANCE.md) and [Phase 4 review](docs/PHASE-4-REVIEW.md).

## Desktop interface

The workspace uses a collapsible navigation rail, local Baroju branding and compact employee and leave registers. Appearance is configured in Settings. See the [design system](docs/DESIGN-SYSTEM.md) and [UI review](docs/UI-UX-REVIEW.md).

Run the optional visual fixture after building on Windows:

```powershell
$env:BAROJU_UI_REVIEW = '1'
try { npm run smoke } finally { Remove-Item Env:BAROJU_UI_REVIEW }
```

The smoke launcher creates a fresh temporary profile. Visual fixtures run only within that test process. Captures are written to `out/screenshots`.

## Leave management

Phase 3 adds effective-dated policies, working rosters, an entitlement ledger, requests, a calendar and spreadsheet reports. Start with [Leave management](docs/LEAVE-MANAGEMENT.md), [Policy setup](docs/LEAVE-POLICIES.md), [Calculation rules](docs/LEAVE-CALCULATIONS.md) and [Opening imports](docs/LEAVE-IMPORT.md). The [Phase 3 review](docs/PHASE-3-REVIEW.md) records verification and deployment gates. Installation commands are unchanged.

Private internal Windows desktop application. **Not production-ready. Use fictional data only.**

## Start on Windows
Install Git and Node.js 22.12+ or 24 LTS for Windows x64. Phase 0 was tested with Node.js 24.13.0. Open PowerShell in this folder:

```powershell
npm ci
npm run setup:electron
npm run typecheck
npm test
npm run build
npm run smoke
npm run dev
```

Use `npm install` when changing dependencies. Project npm settings disable automatic install scripts. Run `npm run setup:electron` after each clean install or Electron update. The SQLite package includes its Windows x64 native binding. The smoke test launches the built application twice with an isolated temporary profile. Run `npm run dist` on Windows after release gates pass to produce the NSIS installer in dist. The first install requires internet. Normal application use is offline.

Phase 1 includes local administrator onboarding, sign-in and locking, the employee register, audit search, workspace settings and encrypted backup and recovery. At first launch create the administrator and store the recovery codes offline. The database lives under Electron's userData/database directory. Use fictional data during review.

Read [Administrator access](docs/AUTHENTICATION.md), [Backup and recovery](docs/BACKUP-RECOVERY.md) and the [Phase 1 review](docs/PHASE-1-REVIEW.md) before a deployment decision.

## Codex handoff
Open this folder in Codex locally. Read AGENTS.md and docs/ROADMAP.md. Use docs/CODEX-PROMPTS.md one phase at a time. Review changes and tests before committing.

```powershell
git init -b main
git add .
git commit -m "chore: initialize Baroju HRMS starter"
```

## Validation status
Phase 2 adds a paginated personnel register, dated assignments and remuneration, versioned attachments and local spreadsheet exchange. Start with [Employee management](docs/EMPLOYEE-MANAGEMENT.md) and [Employee import and export](docs/EMPLOYEE-IMPORT.md). See the [Phase 2 review](docs/PHASE-2-REVIEW.md) for evidence and release gates.

See [Phase 0 security and verification results](docs/SECURITY.md) for dependency versions, audit exceptions, runtime checks and outstanding release gates.
