# Templates and signatories

The migration creates one example version for each of the eight correspondence types. HR must review and approve the wording before first use. These examples make no determination of employment law, benefits or contractual rights.

| Code | Record | Fields required in the wording |
|---|---|---|
| EC | Employment confirmation | Name, commencement, position |
| SC | Salary confirmation | Name, basic salary |
| LA | Leave approval | Name, leave type, dates and counted days |
| CS | Certificate of service | Name, commencement, position |
| CR | Contract renewal | Name, contract start and type |
| SA | Salary adjustment | Name, basic salary and rate start |
| PC | Probation confirmation | Name and confirmation date |
| GC | General HR correspondence | Name |

Use Documents → Templates. Select a version, edit its subject and plain-text body, and use the field picker to insert tokens such as `{{fullName}}`. Only listed fields resolve. Missing values, unsupported placeholders and markup block processing. Salary fields are restricted to SC and SA. Only EC and SC allow the optional identityType and identityNumber tokens. The new proposed EC wording also uses employeeNumber, department, contractType and contractExpirySentence. The last token expands to a whole sentence when an expiry exists and an empty string for open-ended contracts. Each requested identity field must be present before issuance. HR can approve a different version without identification. Medical information and private notes are excluded from the field registry. HR remains responsible for sensitive details typed into free text.

Save changes as a new unapproved version with an effective date. Check the saved wording, re-enter the administrator password and approve the version. Archival prevents future use. Issued documents retain the template ID, version and final text.

In Signatories, enter the designation, permitted codes, authorisation period and stamp permission after verifying the officer's authority. Record the actual officer or approval reference for each letter. For electronic signing, enroll the authorised officer and save a new template version. Set the signature and stamp independently to Required, Optional or Forbidden. Required blocks issuance without the selected mark. Optional permits either choice. Forbidden blocks selection. Existing versions retain Forbidden for electronic signatures and Optional for stamps. Approve the new version before creating drafts under its rules. [Enrollment procedure](ELECTRONIC-SIGNATURES.md).

In Letterhead & stamp, import a company-approved transparent PNG with the administrator password. Maximum input is 1 MiB and 1600 pixels per side. Each validated, re-encoded image receives a separate identifier and hash. Retiring a version preserves historical use. The operator explicitly selects a stamp for each issuance. A stamp image conveys no cryptographic signature or proof of an officer's consent.
