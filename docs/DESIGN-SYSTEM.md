# Desktop interface

The original Baroju letterhead is loaded from the packaged local branding directory. The workspace uses a persistent sidebar, account menu and task-specific forms. The public account screen uses the same letterhead and unmounts employee records on lock or sign-out. The dashboard shows the current register count. Leave Management, Documents and Reports expose their availability only.

Tailwind 3 compiles locally through PostCSS. The local shadcn-style Button uses Radix Slot, class-variance-authority, clsx and tailwind-merge. Primary buttons use #432D73 and validation accents use #E3352E. Segoe UI uses the Windows system font. Light and dark workspaces share layout and focus treatments. Labels, native inputs, password-manager autocomplete, keyboard-visible focus, status feedback and confirmation before restore support desktop operation.

The Windows smoke run writes a dashboard capture with fictional data to out/screenshots/phase1-dashboard.png. Release review should include 1366×768 at the target Windows scaling, dark mode, keyboard-only navigation and assistive technology.
