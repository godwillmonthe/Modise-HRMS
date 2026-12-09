# Opening balances and verified holidays

Use **Leave Management → Import**. Choose CSV or XLSX through the native file picker. Prepare one worksheet with up to 1,000 data rows. Use the exact header order below. Supply ISO dates and plain values. Existing workbook bounds and formula and macro restrictions apply.

| Import | Header |
| --- | --- |
| Opening | `employeeNo,leaveType,effective,days,source` |
| Holiday | `date,observed,name` |

Employee numbers and leave type names must exist. A confirmed assigned policy must track balances on the effective date. Days accept up to six decimal places. Record the opening's source without personal or medical details. The opening is permitted once per employee and leave type, before other entries or any entries on the same effective date. Subsequent reconciliations require an adjustment and reason.

For holidays, select the calendar and leave the observed cell empty unless a substitute applies. Original dates must belong to the selected year. Duplicate dates require manual correction. HR must reconfirm the year following changes.

Preview validates the complete file inside a rolled-back transaction and displays row errors or a sample of up to 25 valid rows. Resolve all errors before confirming. Confirmation revalidates and commits all rows and audit events together. Cancellation, locking and logout discard the preview. Re-importing an existing opening fails. Retain original evidence in controlled HR storage.
