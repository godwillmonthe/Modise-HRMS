# Employee management

## Register and profiles

Sign in as the local HR administrator and select Employees. The register initially excludes archived records. Search matches employee names and numbers. Combine department, position, work site, status, archive and upcoming-expiry filters. Click a sortable column heading to change direction. Each page contains 10, 25, 50 or 100 register summaries. Opening a name fetches the authorised profile. Identification, addresses, remuneration and medical document details are excluded from register summaries.

Create departments, positions and sites in Organisation or directly beside their selectors during registration or correction. Inline creation selects the new unit and preserves the other form fields. Deactivation removes a unit from new assignments and preserves its ID in historical records. Renaming updates its display label everywhere. The company defines its own organisational structure. The default sequence starts at BRJ-0001. Prefix, numeric width and next number are configurable. An explicitly supplied employee number is preserved. Automatic numbering skips existing numbers inside the registration transaction.

Use New employee to record names and commencement. Identification, manager, contract, emergency contact and compensation can be omitted. Search for a reporting manager by name or employee number, select the matching person or leave the field unassigned. If an optional section is entered, its required components must be complete. The existing Omang input check accepts nine digits. Passport, Foreign national ID and Other identification accept nonblank printable text up to 80 characters. Use the issuer’s exact capitalization and leading zeros. These checks validate input format only. The application blocks repeated numbers case-insensitively and repeated normalized identification within the same identification type, including archived records. Investigate duplicates manually. No banking data is collected.

The profile has Overview, Personal information, Employment, Compensation, Emergency contacts, Documents, Employment history and Leave tabs. Personal details and emergency contacts can be edited independently. Archiving changes register visibility and preserves employment status and history. Restore the record before adding employment information.

## Correct a registration

Use **Personal information → Edit employee information** for names, identification and contact details. Use the Emergency contacts tab for the emergency contact.

For missing assignment information, open **Employment → Correct Record**. For an older assignment or contract, use its row action in Employment or Employment history. Complete missing contract creates the first contract for an employee who has none. Review the displayed previous and proposed values, supply a reason, reconcile any linked records, re-enter the administrator password and confirm. Employment history lists the saved correction separately from lifecycle events.

Assignment effective dates stay fixed. The initial assignment for new registrations defaults to commencement. A legacy assignment with a blank stored date retains that value. The interface shows commencement as context. Use Overview for employee number and commencement corrections under the same review controls. Contract date corrections must respect neighbouring contracts and recorded renewals.

Dependency screening conservatively flags all posted leave, approved absences, policy assignments, compensation periods and issued letters linked to the employee. HR records its reconciliation decision or follow-up reference. Use existing adjustment and supersession workflows for any subsequent changes. Acknowledging a dependency does not alter the linked data.

## Employment and compensation

Enter lifecycle changes in the Employment tab, with an effective date and reason. Events and assignment snapshots commit together. Dates are ISO calendar dates. Use Record Employment Change for actual promotions, transfers and renewals. The form defaults to today. Future-effective events remain unsupported. A future scheduling feature would need separate planned events, activation ordering and conflict checks before posting. Enter changes chronologically through today in the configured workspace time zone. Same-day events retain entry order. Initial employment can establish a migrated employee's unknown commencement and status. Confirmation changes Probation to Active. Resignation, termination and retirement create former-employee statuses. Re-employment requires a former employee. Work-site changes preserve the original employment commencement date.

Contract renewals append a contract with a later start date. The register shows the latest contract whose start is on or before today. Contracts, probation periods and document expirations use an inclusive 30-day dashboard window. Absence of an expiry means unknown or open-ended, according to the recorded terms. No automatic legal decisions are made.

Enter remuneration in major currency units with at most two decimal places. Each fixed allowance has its own name and amount. SQLite stores integer minor units. Rates are keyed by employee and effective start. A new rate closes an earlier open rate on the preceding date. An inserted open rate before a later rate ends the day before the later start. Explicit overlapping ranges and duplicate starts are rejected. The as-of operation includes both endpoints and returns the rate, individual allowances and total, or no rate for a gap. Use the Compensation tab to inspect current, future or historic remuneration.

## Documents

Select a PDF, JPEG or PNG through the main-process native picker. The application checks extension, signature, size and local path. Files have a 5 MiB individual and 32 MiB combined content budget. Contents are stored as immutable SQLite BLOBs under generated UUIDs. Registration of the bytes, metadata, hash, version and audit event forms one transaction. Interrupted or failed inserts cannot leave an orphaned file. Reusing the same employee, title and category creates a new version. Archive older versions as appropriate.

Document content is never rendered inside the application. Explicit export verifies the content hash, requires a new filename and writes outside managed application folders. Medical fitness exports additionally require the administrator's current password. The application does not inspect medical contents. Exported files require separate Windows permissions, safe viewing software and appropriate retention. The application checks signatures and integrity; malware scanning remains a deployment responsibility.
