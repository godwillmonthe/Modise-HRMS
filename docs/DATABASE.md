# Database design

## Schema version 6

The additive migration creates `doc_signatures`, keyed by officer and version. Each row stores canonical PNG bytes, dimensions, digest, enrollment method, consent confirmation, evidence reference, operator and creation time. A partial unique index permits one active version per officer. A trigger protects its contents and enrollment metadata. Retirement retains historical bytes.

`doc_templates` gains independent signature and stamp rules, defaulting to Forbidden and Optional respectively. A trigger prevents changing these in place. `doc_issued.signature` references the exact selected version and is nullable for unsigned and historical records. The issued snapshot records the selected asset version and hash.

## Schema version 5

The additive migration creates employment_revisions and an employee index. Each revision records its target, actor, UTC timestamp, old and new values, display labels, reason, dependencies and reconciliation note. Assignment and contract row identities survive correction. Existing identification type and number columns are text. Migration neither rewrites identifiers nor infers types.

Document drafts gain a sourceChanged flag. Personnel, assignment and contract corrections invalidate affected employee drafts and increment draft revision counters. An additional unapproved EC template version is allocated after the current maximum, including on installations with custom versions. Issued rows and earlier template versions remain intact.

## Schema version 4

The transactional migration adds doc_templates (one row per version), doc_signers, doc_stamps, doc_drafts, doc_issued, doc_sequences, doc_config and doc_history. Employee, template, signatory, stamp and replacement keys preserve relationships. Issued rows include final PDF bytes, digest, source snapshots, operator and issuance timestamp. Separate lifecycle events preserve immutable issued content. Unique constraints cover the official reference and each type/year/sequence tuple. Existing employee identifiers and leave ledger entries carry forward. Older databases receive a pre-migration snapshot. [Reference and recovery semantics](DOCUMENT-ISSUANCE.md).

## Implemented schema version 3

An online SQLite snapshot precedes the transactional v2 upgrade. Migration 3 retains personnel tables and creates empty leave structures. `leave_types` and `leave_versions` store classifications and immutable rulesets. `leave_assignments` and `leave_accounts` link employees and types. `work_schedules`, `rosters`, `roster_exceptions`, `holiday_years` and `holidays` provide effective coverage. `leave_requests`, `leave_documents`, `leave_days` and `leave_history` capture the workflow, evidence and daily calculation. `leave_ledger` indexes employee, type and date, with unique transaction source and opening constraints. `accrual_runs` uniquely identifies assignment and period. Store amounts in millionths of one day. See [calculation semantics](LEAVE-CALCULATIONS.md).

## Implemented schema version 2

Migration 2 is additive and transactional. Opening a version-one database takes an online backup first. Employees retain their IDs, numbers, names and original free-text fields. Legacy position and site names populate organisation units. An undated initial assignment reports Unconfirmed until HR verifies status and commencement. Migration does not split a legacy full name or invent dates.

| Table | Contents |
| --- | --- |
| employees, personnel | Existing employee key and number plus optional structured personal details, normalized identification, commencement and archival state |
| org_units | Department, position and site names with kind-specific uniqueness and availability |
| employee_sequence | Prefix, width and next number |
| assignments, events | Dated snapshots of organisation, manager and status, plus lifecycle reasons and UTC event creation |
| contracts | Contract type, start, optional expiry and probation end |
| pay_rates, allowances | Inclusive effective periods with integer minor-unit basic pay and itemized fixed allowances |
| contacts | Current named emergency contact and telephone details |
| employee_files | Generated storage UUID, title, category, dates, immutable bytes, SHA-256, length, version and archive flag |

Foreign keys link personnel data to employees and organisational IDs. Indexes cover case-insensitive names, identification, assignment dates, documents, compensation starts and lifecycle dates. The register excludes sensitive columns at query time. Employee numbers remain unique across archival. See EMPLOYEE-MANAGEMENT.md for effective-date rules.

## Implemented schema version 1

SQLite user_version and the migrations table record the applied version and UTC application time. Existing version-zero files receive a SQLite online backup beside the database before an immediate transaction applies the additive migration. These local pre-upgrade copies contain plaintext and need the same access controls as the live database. Newer versions are refused. WAL and foreign keys are enabled. The existing employees table, unique employee numbers and primary keys are preserved.

| Table | Purpose |
| --- | --- |
| users | Single administrator (id 1), unique normalized username, display name, salted scrypt verifier and recovery-code acknowledgement |
| recovery | Unique code digest linked to the administrator |
| throttle | Single persistent failure counter and next permitted time in epoch milliseconds |
| settings | Validated workspace preferences, serialized as JSON |
| audit | Integer event ID, UTC timestamp, actor, action, entity, optional target, outcome and sanitized metadata |
| backups | Generated backup identifiers, UTC creation times and committed restore markers |
| migrations | Applied schema version and UTC timestamp |

Audit indexes support action/outcome/date filters and timestamp lookup. Phase 1 exposes employee creation and retrieval. Employee modifications will require an audit write in the same transaction once editing is introduced.

## Target domain schema

| Table | Key fields / constraints |
|---|---|
| employees | id, employee_no unique, full_name, identity_type, identity_number, dob, phone, address, status, department_id, position_id, site_id, start_date, archived_at |
| departments / positions / sites | id, name unique, active |
| employment_contracts | id, employee_id FK, type, start_date, end_date, status |
| compensation_history | id, employee_id FK, effective_date, basic_thebe, allowance_thebe, currency BWP; unique employee/effective date |
| emergency_contacts | id, employee_id FK, name, relationship, phone |
| leave_types | id, code unique, name, active |
| leave_policies | id, leave_type_id FK, effective_from, entitlement_units, accrual_method, carryover_rule, version |
| leave_requests | id, employee_id FK, leave_type_id FK, start_date, end_date, units, status, approved_by, approved_at, policy_id |
| leave_ledger | id, employee_id FK, leave_type_id FK, effective_date, signed_units, event_type, request_id FK nullable, idempotency_key unique, reversal_of FK nullable |
| public_holidays | date, site_id nullable, name |
| roster_days | employee_id, date, scheduled_work_units; unique employee/date |
| employee_documents | id, employee_id FK, storage_key unique, original_name, mime, hash, created_at |
| document_templates | id, code, version, body, active; unique code/version |
| generated_documents | id, employee_id FK, reference unique, template_id FK, snapshot_json, storage_key, hash, issued_by, issued_at, supersedes_id nullable |
| document_sequences | type, year, next_number; composite PK |
| users | id, username unique, password_hash, active |
| audit_logs | id, actor_id, action, entity_type, entity_id, timestamp, redacted_details |
| settings | key PK, value_json |

Schema v3 uses 1,000,000 integer units per day, including 500,000 per half day. Balance = sum of ledger units through date. Approval and deduction in one transaction; unique idempotency keys prevent duplicate accrual/deductions. Reversals append entries. Prevent overlapping approved leave. Store effective policy version and computed dates. Avoid logging identity numbers or salaries in plaintext audit details. Index employee/status/date foreign keys and report filters. Restrict deletes; preserve history. Test migration, rollback/recovery, duplicate approval and leap-year/date boundaries.
