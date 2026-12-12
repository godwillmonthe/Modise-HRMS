# Electronic signatures

## Enroll an officer's signature

In **Documents → Signatories**, select the officer and check their designation, permitted document types, effective dates and authorisation. Obtain permission covering both storage and use. Choose **Add signature**, or **Replace signature** for an officer with an active version.

| Method | Operator workflow |
| --- | --- |
| Upload | Choose a local PNG or baseline JPEG. Transparent PNGs preserve the paper background. |
| Draw | Use the drawing pad with a mouse or a device providing touch or pen pointer events. Undo the last stroke or clear the pad and start again. |
| Scan | Select a local image, crop each edge, adjust contrast and optionally remove the light background. Check that faint strokes remain visible against the transparency preview. |

The input limit is 2 MiB, 2,048 pixels per side and two million pixels in total. Select a smaller crop or lower-resolution source if necessary. Empty, uniformly coloured and fully transparent marks fail validation. The main process verifies the submitted PNG, decodes and re-encodes its pixels, and records the dimensions and SHA-256 digest.

Confirm the officer's permission, enter the authorisation record or reference and re-enter the administrator password. Keep the underlying evidence under company access controls. Avoid putting employee or medical details in the reference. The history shows the enrollment method, version, date, authorisation reference and hash. Secure preview requires reauthentication and returns a rendered review page.

## Replace or withdraw permission

Replace the signature when the officer supplies a new authorised image. Only one version can be active for an officer. Use **Deactivate signature** and reauthenticate to withdraw it from future use. Editing the signatory's identity or authority can also retire the active version. Review those details and obtain fresh authorisation before enrolling a replacement. An old issued letter continues to export its original archived bytes.

## Issue a signed letter

1. In **Documents → Templates**, save a new version with the required signature and stamp settings. Review and approve it. Existing template versions initially forbid an electronic signature.
2. Create or resume a draft using the appropriate approved version. Check the employee, recipient, wording and effective date. Ordinary draft previews and exports use the DRAFT watermark and reserve space with placeholders.
3. Select the eligible officer and explicitly select their active signature version. Select the stamp separately when permitted. Record who actually authorised the letter or the approval reference.
4. Review the reference, selections and layout. Confirm officer authorisation, reauthenticate and issue. If a version or source value changed during review, reopen the review before issuing.
5. Export the PDF from the issued register. Check the signature above the name and designation and, where selected, the stamp. Export and reprint retrieve the archived PDF. [Issuance and restoration](DOCUMENT-ISSUANCE.md).

## Custody and acceptance

Keep an independent record of the officer's permitted document types, effective dates, consent reference and any withdrawal or replacement. A restored backup can predate the latest withdrawal. Compare the inventory with that independent record and retire obsolete signatures or stamps before confirming signing authority on the restored installation. Keep historical versions attached to the letters already issued. [Recovery procedure](BACKUP-RECOVERY.md).

The signature image depicts handwriting. The company stamp is a separate graphic. SHA-256 lets HRMS check stored bytes against its recorded digest. Certificate-based PDF signing would require signing keys and a certificate-validation process. This workflow provides no certificate or independent proof of signer identity.

A recipient can copy an embedded image from a legitimately exported PDF. An authorised viewer can take a screenshot. A compromised Windows account can access local data, printer output or spool files. Restrict access to the profile, backups, source scans and exports, and apply the deployment disk-encryption controls. HR must establish legal suitability, officer authority and recipient acceptance for each intended use before deployment.
