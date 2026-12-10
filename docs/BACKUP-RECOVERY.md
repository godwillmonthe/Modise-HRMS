# Backup and recovery on Windows

## Correspondence after recovery

The encrypted SQLite snapshot includes template versions, signatories, stamp assets, drafts, PDFs, historical data, lifecycle events and sequence state. Restore validates staged schema and PDF/stamp hashes before replacing live records. Supported schema v1–v4 backups migrate to v5 during staging. Schema v5 backups also retain employment correction revisions and draft review flags. After login, compare historical letters against the external dispatch register. Issuance stays blocked per type and year until HR confirms its next unused number. Reauthentication and reconciliation apply on a replacement laptop as well. [Recovery procedure](DOCUMENT-ISSUANCE.md).

Schema version 2 stores managed employee documents as transactional BLOBs within SQLite. The online database snapshot includes their metadata, versions and bytes together. Restore checks each content hash and size before replacing live records. Existing managed documents and issued directories remain covered by the original manifest. A version-one backup is checked against the historical schema, migrated in staging and validated against the current schema before replacement. Keep the pre-upgrade and pre-restore safety copies until HR verifies record and file consistency.

Individual personnel attachments are limited to 5 MiB and aggregate attachment bytes to 32 MiB. The existing whole-backup envelope limit also applies to the database and other managed content. Monitor backup size on the target device before importing large document collections.

## Create and schedule

Sign in, open **Backup & Restore**, enter a passphrase of at least 12 characters and select a company-controlled folder outside the application profile. Keep the passphrase separately. Backup filenames contain a generated identifier. Files include the SQLite snapshot and supported regular files beneath the managed documents and issued directories. The native folder picker runs in the main process.

The version-one envelope uses the BRJHR001 header, a random 16-byte salt, 12-byte nonce, 16-byte authentication tag and AES-256-GCM ciphertext. The header is authenticated. Scrypt derives the key with the password-hashing cost parameters. The encrypted manifest records relative names and SHA-256 hashes. The implementation caps manifest plaintext at 64 MiB and 2,048 entries including the database. Paths must use supported portable filenames. Linked files and directories are rejected. Confirm size limits before importing employee documents in a future phase.

Select **Schedule with this Windows account** during a manual backup to retain an encrypted schedule locally. Electron safeStorage protects the destination and secret with Windows DPAPI. A process operating as the same Windows user may decrypt them. This file is outside the backup. The main process checks the schedule once per minute while the application is open and unlocked. The default interval is one day. A disconnected drive or locked session delays the next backup. The dashboard shows overdue backups. Without an enrolled destination, the administrator supplies the passphrase interactively. A manual backup with **Ask me each time**, a successful restore, or saving interval zero removes the saved schedule.

Retention applies per selected destination to files whose generated IDs are recorded in this workspace. Safety snapshots are separate. Verify a backup by restoring it in an isolated profile before relying on it. The application cannot reconstruct a lost backup passphrase.

## Restore

1. On a replacement laptop, secure the Windows account and disk, install the compatible application and provision a temporary local administrator. Keep the original external backup intact.
2. Open **Backup & Restore**. Enter the current workspace administrator password and the backup passphrase, confirm replacement and select the encrypted file.
3. The main process reauthenticates, checks envelope size, authenticates the ciphertext, checks manifest paths and hashes and stages the contents. It checks SQLite integrity, foreign keys, schema version and schema definitions.
4. Before replacement, the application writes an encrypted safety snapshot under the current profile’s backups directory using the selected backup’s passphrase. Keep it until the restored workspace has been checked.
5. SQLite restores records transactionally from the staged database using the existing main connection. The staging reader closes and the attached database detaches after import. A local journal coordinates managed directory swaps with a transaction marker. On restart, the application rolls back incomplete swaps or cleans up a committed restore.
6. Sign in with the credentials in the restored snapshot. Check employees, documents, settings and the restoration audit events. Re-enrol the backup schedule on the new machine.

An older snapshot restores earlier passwords, recovery-code validity, throttling and audit history. A code used after that backup may work again. Events after the snapshot survive in the safety copy. Restrict access to every backup and review restored credentials before resuming work. Backup snapshots and staged plaintext may temporarily reside on the protected local disk. Interrupted staging before journal creation may leave a temporary directory requiring administrator inspection.

## Restoring leave records

Schema v3 snapshots include leave policies and assignments, rosters, holiday calendars, the ledger, requests, accrual outcomes and references to personnel documents. Restoration authenticates the envelope, checks the staged database and transfers dependent tables in foreign-key order. Supported v1 and v2 databases are verified against their expected schema and upgraded in staging. Their restored workspace has empty leave tables. After a current-version restore, compare an employee balance on a known date, an approval or cancellation, its ledger entries and the supporting document. Restoring older data also restores older approval and accrual history. Reconcile intervening decisions before processing new requests.
