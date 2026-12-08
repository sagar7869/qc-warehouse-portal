-- QC Warehouse Portal - Supabase / PostgreSQL starter schema
-- Apply in a NEW Supabase project only after reviewing. Do not expose service_role keys.
create extension if not exists pgcrypto;

create table if not exists vendors (
 id uuid primary key default gen_random_uuid(),
 name text not null unique,
 contact_name text, phone text, email text, address text,
 created_at timestamptz not null default now()
);
create table if not exists materials (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 category text,
 default_unit text,
 is_batch_tracked boolean not null default false,
 is_expiry_tracked boolean not null default false,
 created_at timestamptz not null default now(),
 unique(name)
);
create table if not exists inward_entries (
 id uuid primary key default gen_random_uuid(),
 inward_code text not null unique,
 inward_date date not null,
 vendor_id uuid references vendors(id),
 company text,
 invoice_number text not null,
 invoice_date date,
 from_location text,
 to_location text not null,
 invoice_drive_url text,
 remarks text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(vendor_id, invoice_number, invoice_date)
);
create table if not exists inward_items (
 id uuid primary key default gen_random_uuid(),
 inward_id uuid not null references inward_entries(id) on delete restrict,
 material_id uuid references materials(id),
 material_name text not null,
 total_qty numeric(14,3) not null check(total_qty >= 0),
 unit text not null,
 item_line_no integer,
 created_at timestamptz not null default now(),
 unique(inward_id,item_line_no)
);
create table if not exists batches (
 id uuid primary key default gen_random_uuid(),
 inward_item_id uuid references inward_items(id),
 material_id uuid references materials(id),
 material_name text not null,
 vendor_id uuid references vendors(id),
 batch_number text not null,
 manufacturing_date date,
 expiry_date date,
 received_qty numeric(14,3) not null default 0,
 available_qty numeric(14,3) not null default 0,
 unit text not null,
 warehouse_location text,
 label_drive_url text,
 remarks text,
 created_at timestamptz not null default now(),
 unique(material_name,batch_number,warehouse_location)
);
create table if not exists qc_inspections (
 id uuid primary key default gen_random_uuid(),
 inspection_code text not null unique,
 inward_item_id uuid not null references inward_items(id),
 inspection_date date not null,
 stage text not null check(stage in ('Sample','Final','Re-inspection','Additional')),
 checked_qty numeric(14,3) not null check(checked_qty >= 0),
 accepted_qty numeric(14,3) not null default 0 check(accepted_qty >= 0),
 defective_qty numeric(14,3) not null default 0 check(defective_qty >= 0),
 hold_qty numeric(14,3) not null default 0 check(hold_qty >= 0),
 action_taken text,
 photo_drive_url text,
 remarks text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(accepted_qty + defective_qty + hold_qty <= checked_qty)
);
create table if not exists qc_defects (
 id uuid primary key default gen_random_uuid(),
 inspection_id uuid not null references qc_inspections(id),
 defect_category text not null,
 damage_type text,
 defect_qty numeric(14,3) not null check(defect_qty >= 0),
 reason text not null,
 action_taken text,
 photo_drive_url text,
 created_at timestamptz not null default now()
);
create table if not exists hold_records (
 id uuid primary key default gen_random_uuid(),
 inward_item_id uuid not null references inward_items(id),
 inspection_id uuid references qc_inspections(id),
 hold_date date not null,
 hold_qty numeric(14,3) not null check(hold_qty >= 0),
 reason text not null,
 cleared_qty numeric(14,3) not null default 0,
 cleared_date date,
 approval_given_by text,
 approval_date date,
 approval_remarks text,
 status text not null default 'Open' check(status in ('Open','Partially Cleared','Cleared','Rejected')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(cleared_qty <= hold_qty)
);
create table if not exists material_movements (
 id uuid primary key default gen_random_uuid(),
 movement_code text not null unique,
 movement_date date not null,
 movement_type text not null check(movement_type in ('MTR','Midmile','WH to WH','Other')),
 material_name text not null,
 from_location text not null,
 to_location text not null,
 dispatch_qty numeric(14,3) not null check(dispatch_qty >= 0),
 received_qty numeric(14,3) check(received_qty >= 0),
 unit text not null,
 vehicle_number text,
 challan_number text,
 status text not null,
 photo_drive_url text,
 remarks text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists quality_issues (
 id uuid primary key default gen_random_uuid(),
 issue_code text not null unique,
 inward_item_id uuid references inward_items(id),
 batch_id uuid references batches(id),
 record_date date not null,
 material_name text not null,
 vendor_id uuid references vendors(id),
 category text not null check(category in ('QC Rejected','Damaged','Expired','Near Expiry','Hold','Short / Excess','Vendor Return','Replacement')),
 quantity numeric(14,3) not null check(quantity >= 0),
 unit text not null,
 reason text not null,
 action_taken text,
 return_date date,
 hold_cleared_date date,
 approval_given_by text,
 approval_date date,
 photo_drive_url text,
 remarks text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists vendor_returns (
 id uuid primary key default gen_random_uuid(),
 return_code text not null unique,
 issue_id uuid references quality_issues(id),
 inward_item_id uuid references inward_items(id),
 vendor_id uuid references vendors(id),
 return_date date not null,
 return_qty numeric(14,3) not null check(return_qty >= 0),
 unit text not null,
 reason text not null,
 replacement_expected boolean not null default false,
 replacement_received_qty numeric(14,3) not null default 0,
 replacement_received_date date,
 status text not null default 'Pending',
 challan_drive_url text,
 remarks text,
 created_at timestamptz not null default now()
);
create table if not exists activity_logs (
 id uuid primary key default gen_random_uuid(),
 table_name text not null,
 record_id uuid not null,
 action text not null,
 changed_by text not null default 'Owner',
 changed_at timestamptz not null default now(),
 old_data jsonb,
 new_data jsonb
);

create index if not exists idx_inward_date on inward_entries(inward_date);
create index if not exists idx_invoice_number on inward_entries(invoice_number);
create index if not exists idx_inspection_item_date on qc_inspections(inward_item_id,inspection_date);
create index if not exists idx_batch_expiry on batches(expiry_date);
create index if not exists idx_movement_date on material_movements(movement_date);
create index if not exists idx_issue_date_category on quality_issues(record_date,category);

-- Expiry view: app should send reminders at 30 days and 7 days before expiry.
create or replace view batch_expiry_watchlist as
select id, material_name, batch_number, expiry_date, available_qty, unit, warehouse_location,
       (expiry_date - current_date) as days_to_expiry,
       case when expiry_date < current_date then 'Expired'
            when expiry_date <= current_date + 7 then 'Expires within 7 days'
            when expiry_date <= current_date + 30 then 'Expires within 30 days'
            else 'OK' end as expiry_status
from batches
where expiry_date is not null and expiry_date <= current_date + 30;
