# Baroju HRMS — development starter
Private internal Windows desktop application. **Not production-ready. Use fictional data only.**

## Start on Windows
Install Git, Node.js 22 LTS (or a compatible supported LTS) and Windows C++ build tools if native SQLite compilation requires them. Extract this folder, open PowerShell here:

```powershell
npm install
npm run typecheck
npm test
npm run dev
```

npm is used for the initial scaffold rather than pnpm to reduce setup steps. Commit the generated package-lock.json after successful installation. Use `npm ci` subsequently. Run `npm run dist` on Windows only after release gates pass; it produces an NSIS installer in dist. No server or cloud account is required. The first dependency installation requires internet.

The starter includes a dashboard, employee creation/listing, SQLite persistence and original PO letterhead. Other navigation entries are explicitly placeholders. No login, leave engine, backups or issuance yet. Do not deploy to HR until these are complete. The database is under Electron's userData/database directory, not the repository. No real employee data or signature is included. The stamp must be provisioned separately by HR, outside Git.

## Codex handoff
Open this folder in Codex locally. Read AGENTS.md and docs/ROADMAP.md. Use docs/CODEX-PROMPTS.md one phase at a time. Review changes and tests before committing.

```powershell
git init -b main
git add .
git commit -m "chore: initialize Baroju HRMS starter"
```

## Validation status
Source and branding prepared in a Linux environment. Dependencies have not been installed; Electron runtime, typecheck, tests and Windows installer have not been verified. Resolve any dependency or native ABI issues locally before further work. Do not treat version ranges as a security review.
