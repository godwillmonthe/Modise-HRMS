# Architecture

The signature enrollment UI sends bounded PNG data over a scoped IPC channel. The main process decodes and re-encodes it, versions it against an officer and resolves the selected version for issuance. Secure preview returns a composite page. [Signature workflow](ELECTRONIC-SIGNATURES.md).

## Employment corrections

The renderer uses the existing protected personnel bridge for a two-step review and commit. The main-process correction service validates the target record, reporting relationship and dated contract boundaries, screens dependencies, then atomically updates the record, saves its revision and writes the audit event. Lifecycle posting continues through its original service. [Correction workflow](EMPLOYEE-MANAGEMENT.md).

## Document rendering and issuance

A named, authenticated preload API connects the document centre to the main-process repository and transactional issuance service. A disposable sandboxed Electron window renders the original letterhead and escaped content through printToPDF. A fixed Windows.Data.Pdf helper reads PDF bytes on standard input for preview and printing. It accepts a page index and a bounded render width. The renderer receives page images and explicit results. The encrypted vault includes the SQLite archive. [Document centre architecture](DOCUMENT-GENERATION.md).

The renderer owns layout, navigation, theme and display formatting. It obtains dashboard aggregates and bounded operational projections from the existing authenticated personnel and leave capabilities. Theme state can outlive the protected workspace during locking. Employee, leave and other protected component state unmounts with the workspace. The visual fixture runs through the smoke harness in a temporary profile. Production application startup has no fixture path.

Leave uses named capabilities in the existing authenticated preload and main process. `leave-store` manages configuration and ledger entries, `leave-requests` calculates and snapshots each day, `leave-accrual` processes due periods, and `leave-reports` supplies bounded projections. Approvals, deductions, transitions and redacted audits share one SQLite transaction. Desktop sign-in starts catch-up. A timer checks the configured business date while the session is active. No network service or OS scheduler is needed.

The personnel renderer invokes named preload capabilities. Main validates the sender, frame, session and a separate Zod schema for each operation. Personnel owns database projections, effective-date decisions, transactional writes and redacted audit events. Register pages return bounded summaries. A separate profile call provides personal information. The renderer unmounts employee views on session changes. Spreadsheet preview data remains in main and is bound to one session generation. Native selectors supply file paths directly to main. HR records stay local.

Phase 1 uses a single Electron instance and one live main-process database connection. Startup performs compatible migrations and resolves any interrupted file restore before registering IPC. Foundation owns the session state, credential generation counter, throttle and audit services. Its Drizzle repositories share the SQLite connection with transactional credential and recovery operations. The preload enumerates individual capabilities. Session-change notifications carry no credentials or employee data.

The main process checks idle deadlines on protected calls, input and a timer. Long-running backup operations recheck the session generation after native dialogs and cryptographic work. The renderer unmounts protected views when the session changes. Vault stages authenticated snapshots and coordinates SQLite transactions with journalled managed-file swaps. The backup scheduler runs in the unlocked desktop process.
Electron main owns database, filesystem, authentication, PDF and backup. React renderer invokes narrowly typed preload methods. Shared Zod schemas validate both sides; main is authoritative. No listening HTTP server. Use local assets only; production CSP excludes development websocket permissions. Deny navigation, popups and permissions. Keep Electron patched; audit dependencies and sign installer where feasible.

Data root: app.getPath('userData') with database/, documents/, issued/, backups/, private/ and logs/. Restrict Windows ACLs and require BitLocker or equivalent. SQLite is not encrypted by default; assess database encryption with HR. Hash passwords using Argon2id or scrypt with random salt; session lives in main, rate limit attempts, lock on inactivity. Audit records are append-only through app but local administrators can alter files; do not claim tamper-proof logs.

Use versioned migrations with pre-upgrade backup. SQLite WAL and foreign keys; consistent backup via SQLite backup API, never blindly copy a live WAL database. Encrypt backup with authenticated encryption and a separately held recovery secret. Include manifest and hashes, stage restore, validate before atomic replacement, preserve prior state. Do not place confidential files in Git or personal cloud storage.

PDF: local HTML/CSS A4 template rendered by hidden sandboxed window; escape all user data, no external URLs, wait for images/fonts, printToPDF, archive bytes and hash. Use exact PO header SVG (vector text paths and embedded raster assets), original JSON and converted PNGs retained for future editing. Stamp is private runtime asset, not repository asset. Do not extract or reuse handwritten signatures.
