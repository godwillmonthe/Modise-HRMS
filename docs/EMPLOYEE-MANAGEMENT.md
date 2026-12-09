# Employee management

## Register and profiles

Sign in as the local HR administrator and select Employees. The register initially excludes archived records. Search matches employee names and numbers. Combine department, position, work site, status, archive and upcoming-expiry filters. Click a sortable column heading to change direction. Each page contains 10, 25, 50 or 100 register summaries. Opening a name fetches the authorised profile. Identification, addresses, remuneration and medical document details are excluded from register summaries.

Use Organisation to create departments, positions and sites before assigning employees. Deactivation removes a unit from new assignments and preserves its ID in historical records. Renaming updates its display label everywhere. The company defines its own organisational structure. The default sequence starts at BRJ-0001. Prefix, numeric width and next number are configurable. An explicitly supplied employee number is preserved. Automatic numbering skips existing numbers inside the registration transaction.

Use New employee to record names and commencement. Identification, manager, contract, emergency contact and compensation can be omitted. An optional manager uses the employee's internal record ID shown on their profile. If an optional section is entered, its required components must be complete. Omang accepts nine digits and passport identifiers accept 3–40 uppercase letters, digits and hyphens. These checks validate input format only. The application blocks repeated numbers case-insensitively and repeated normalized identification within the same identification type, including archived records. Investigate duplicates manually. No banking data is collected.

The profile has Overview, Personal information, Employment, Compensation, Emergency contacts, Documents, Employment history and Leave tabs. Personal details and emergency contacts can be edited independently. Archiving changes register visibility and preserves employment status and history. Restore the record before adding employment information.

## Employment and compensation

Enter lifecycle changes in the Employment tab, with an effective date and reason. Events and assignment snapshots commit together. Dates are ISO calendar dates. Enter changes chronologically through today in the configured workspace time zone. Same-day events retain entry order. Initial employment can establish a migrated employee's unknown commencement and status. Confirmation changes Probation to Active. Resignation, termination and retirement create former-employee statuses. Re-employment requires a former employee. Work-site changes preserve the original employment commencement date.

Contract renewals append a contract with a later start date. The register shows the latest contract whose start is on or before today. Contracts, probation periods and document expirations use an inclusive 30-day dashboard window. Absence of an expiry means unknown or open-ended, according to the recorded terms. No automatic legal decisions are made.

Enter remuneration in major currency units with at most two decimal places. Each fixed allowance has its own name and amount. SQLite stores integer minor units. Rates are keyed by employee and effective start. A new rate closes an earlier open rate on the preceding date. An inserted open rate before a later rate ends the day before the later start. Explicit overlapping ranges and duplicate starts are rejected. The as-of operation includes both endpoints and returns the rate, individual allowances and total, or no rate for a gap. Use the Compensation tab to inspect current, future or historic remuneration.

## Documents

Select a PDF, JPEG or PNG through the main-process native picker. The application checks extension, signature, size and local path. Files have a 5 MiB individual and 32 MiB combined content budget. Contents are stored as immutable SQLite BLOBs under generated UUIDs. Registration of the bytes, metadata, hash, version and audit event forms one transaction. Interrupted or failed inserts cannot leave an orphaned file. Reusing the same employee, title and category creates a new version. Archive older versions as appropriate.

Document content is never rendered inside the application. Explicit export verifies the content hash, requires a new filename and writes outside managed application folders. Medical fitness exports additionally require the administrator's current password. The application does not inspect medical contents. Exported files require separate Windows permissions, safe viewing software and appropriate retention. The application checks signatures and integrity; malware scanning remains a deployment responsibility.
