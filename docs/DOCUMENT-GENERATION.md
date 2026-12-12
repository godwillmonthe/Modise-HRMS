# Document centre

For paperless correspondence the rendering service places the selected signature above the officer name and designation and groups them for page breaks. Ordinary draft output carries the watermark and reserves space with placeholders. The issued PDF embeds the selected assets and is available for direct export. [Electronic signatures](ELECTRONIC-SIGNATURES.md).

Open Documents in the workspace sidebar. The overview counts saved drafts and issued, voided and superseded records. The register searches employee names and official references, filters by lifecycle and document type, and retrieves 30 records per page. An employee profile's Documents tab keeps personnel uploads alongside a separate correspondence register.

Choose Create, select a letter type, find the employee and enter a reference date and recipient. HR can append plain-text correspondence to the approved wording. Review the employee and recipient before issuance. Each draft retains its template version and a revision number. Editing a stale draft requires reopening it. Draft exports carry a repeating DRAFT watermark and exclude the official stamp.

### Source information

Assignments and compensation use the selected employment reference date. Identity and organisational display names come from the available employee and master records. The system has no independent name history. A renewal requires a recorded renewal event, a salary adjustment requires a prior rate, and probation confirmation requires a confirmation event. Leave approval requires the employee's approved request. Service certificates and general correspondence support historical employment. HR should check employment spells, organisational names and effective dates against source records.

### Rendering and storage

Electron prints escaped text and the original Procurement letterhead. The print asset is a 2400-pixel white-backed rendering of the repository SVG. This preserves its original proportions and avoids black transparency-mask artefacts in Windows PDF viewers. Rebuild it from the reviewed source with Electron and scripts/render-letterhead.cjs. Electron prints correspondence to selectable A4 PDF. The original branding configuration identifies the header source as NIGHT SNACK.docx. An isolated, sandboxed, script-disabled window has no preload or network access. The application archives the exact PDF in SQLite with a SHA-256 digest. Export checks that digest. Page preview and physical printing consume those archived bytes through the bundled Windows.Data.Pdf helper. The printer receives rasterised pages. Physical margins and output quality require review on the target printer.

The Windows build compiles the small reader from source using the x64 .NET Framework compiler and local Windows metadata. Runtime input and output travel over process pipes. No separate PDF npm package is used. Exported copies can be opened outside HRMS and require appropriate Windows permissions and retention controls.
