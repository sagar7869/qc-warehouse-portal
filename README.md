# QC Warehouse Management Portal

A separate, mobile-friendly PWA starter for single-user warehouse QC tracking.

## Current prototype
- Dashboard and navigation for inward, QC inspection, movements, issues/returns, batch expiry, reports and activity history.
- Entry forms with validation for inspected quantity split.
- Browser-local prototype storage and CSV backup export.
- Supabase PostgreSQL starter schema at `database/schema.sql`.
- PWA manifest and service worker.

## Important current limitation
This first milestone is **not yet a live cloud-connected production portal**. Until Supabase credentials are configured, data is stored only in the current browser on the current device. Do not rely on browser storage as the permanent record. Use CSV backup while testing.

## Cloud setup (next step)
1. Create a new Supabase project.
2. Open SQL Editor and run `database/schema.sql`.
3. Copy the Project URL and public anon/publishable key into `config.js`.
4. Implement authenticated data access and row-level security before storing real company records.
5. Configure automated expiry notifications (30 days and 7 days before expiry) using a scheduled server-side job/Edge Function.
6. Connect Drive links as references; the app does not upload files to Drive.

Never place the Supabase `service_role` key in frontend code. Enable RLS and restrict access to the single owner account before production use.

## Deploy as a separate GitHub Pages site
1. Create a new repository named `qc-warehouse-portal`.
2. Upload the contents of this folder to the repository root.
3. In repository Settings → Pages, deploy from the `main` branch and `/ (root)`.
4. Add the resulting site to the phone home screen using the browser's Install app / Add to Home Screen option.

## Data model notes
- One inward header can contain multiple material lines.
- Inspection rows are separate events (sample/final/re-inspection); do not add the same sample quantity twice to cumulative final totals.
- Hold clearance is recorded against the original hold record.
- Movements are distinct from inward transactions.
- Vendor returns and replacements are separately traceable.
- Every record should have a stable ID and created/updated timestamps.

## Planned next implementation steps
- Supabase authentication, RLS policies and live database sync.
- Transaction-linked forms: select an inward item instead of retyping its material/vendor/invoice.
- Multiple material lines per invoice.
- Separate defect rows per defect type and quantity.
- Hold clearance workflow and self-approval audit history.
- Duplicate invoice warning and batch uniqueness checks.
- Batch expiry alerts and notification delivery.
- Monthly Excel workbook with month tabs, PDF six-month appraisal report.
- Google Drive link validation and clickable previews.
