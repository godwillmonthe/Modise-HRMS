# Employee register exchange

## Import

1. Create any referenced departments, positions and sites. Select Employees → Import / Export → Save Excel template.
2. Fill one worksheet with a single header row. Use literal text for identifiers, including numbers with leading zeros. Supply first name, surname and an ISO commencement date. Keep identification numbers as spreadsheet text to preserve leading zeros. Exporting identification type or number requires explicitly selecting sensitive columns and confirming. Optional columns include existing employee number, middle names, department, position, site and identification type/number. Blank employee numbers use the configured sequence.
3. Open the XLSX file or a UTF-8 CSV. For CSV, quote fields containing separators or line breaks and double embedded quotes. Map source headers to the import fields. A template header maps automatically.
4. Validate and preview. The preview displays up to 20 sample rows, the total and row-specific validation errors. Resolve errors in the source file and reopen it. Unknown or inactive units, duplicate numbers, duplicate identification, invalid dates and invalid identification block the entire import.
5. Confirm the validated batch. The main process checks the same rows again against the current database and commits all registrations in one transaction. A failed row rolls the batch back, including sequence changes and audit writes. Cancel or lock to discard the staged data. The UI reports the committed count.

The import cap is 2 MiB, 1,000 data rows, 32 columns and 512 characters per cell. XLSX ZIP inspection limits entries and actual expanded XML bytes. The application accepts a single data worksheet and rejects macro content, formulas, external workbook relationships, document types and unsupported embedded content. A formatted or image-bearing workbook may be rejected. Paste values into a clean template. CSV imports treat cells as text.

## Export

Set the employee register filters before opening Import / Export. Choose columns and confirm the export. The export includes all matching pages up to 10,000 records. Identification and remuneration columns start unchecked and require an additional confirmation. The basic salary column uses integer minor units at today's effective date. Only select fields appropriate for the recipient. Banking data is unavailable.

Save to a new XLSX or CSV outside the application folders. XLSX writes text cells and formula-like text is prefixed with an apostrophe in both formats. The audit trail records the export operation without the exported values. An exported spreadsheet is plaintext and remains accessible after the application locks. Use restricted company-controlled storage and remove obsolete copies according to HR policy.
