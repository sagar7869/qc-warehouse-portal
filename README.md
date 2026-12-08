# QC Warehouse Management Portal

A separate, mobile-friendly single-user warehouse QC portal hosted on GitHub Pages.

## Current implementation
- Google sign-in through Firebase Authentication.
- Firestore records stored under `users/{uid}/records/{recordId}`.
- Live Firestore listener keeps the signed-in user's records in sync across devices.
- Existing browser-local records are merged into Firestore on first successful cloud connection; record IDs are retained to avoid duplicate uploads.
- Material inward, QC inspection, movements, issues/returns, batch expiry, reports and activity history.
- CSV backup export and PWA support.

## Firebase setup
1. Firebase project: `qc-warehouse-portal`.
2. Enable Google provider in Firebase Authentication.
3. Create a Firestore database.
4. Add the GitHub Pages host domain to Authentication → Settings → Authorized domains.
5. Publish Firestore rules that restrict access to the single authorized UID.

Example single-user rules (replace the UID with the owner's Firebase Authentication UID):
```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null
        && request.auth.uid == "OWNER_FIREBASE_UID";
    }
  }
}
```

The Firebase web configuration in `config.js` is public client configuration. Security is enforced by Firebase Authentication and Firestore Rules. Never put service-account credentials or private keys in frontend files.

## Data and backup notes
- Firestore is the cloud source of truth after the cloud connection succeeds.
- Browser storage is retained as a local cache/fallback.
- Keep regular CSV backups while testing.
- Do not enter live production records until a test record has been saved, the Firestore document is visible in the console, and the same record has loaded on another device.
- Photos and invoices are stored as Google Drive links; this portal does not upload files to Drive.

## Planned enhancements
- Inward-linked QC inspection selection and multiple material lines per invoice.
- More detailed defect rows and hold-clearance workflow.
- Duplicate invoice and batch checks.
- 30-day and 7-day expiry alerts.
- Monthly Excel workbook and six-month PDF appraisal report.
