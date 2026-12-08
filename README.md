# Baroju HRMS — development starter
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

The starter includes a dashboard, employee creation/listing, SQLite persistence and original PO letterhead. Other navigation entries are explicitly placeholders. No login, leave engine, backups or issuance yet. Do not deploy to HR until these are complete. The database is under Electron's userData/database directory, not the repository. No real employee data or signature is included. The stamp must be provisioned separately by HR, outside Git.

## Codex handoff
Open this folder in Codex locally. Read AGENTS.md and docs/ROADMAP.md. Use docs/CODEX-PROMPTS.md one phase at a time. Review changes and tests before committing.

```powershell
git init -b main
git add .
git commit -m "chore: initialize Baroju HRMS starter"
```

## Validation status
See [Phase 0 security and verification results](docs/SECURITY.md) for dependency versions, audit exceptions, runtime checks and outstanding release gates.
