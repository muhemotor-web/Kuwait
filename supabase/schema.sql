-- ============================================================================
-- Kuwait Visa Portal — Supabase Database Schema
-- Run this SQL inside Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- Ensure pgcrypto is available for gen_random_uuid()
create extension if not exists pgcrypto;

-- 1. Visa Applicants table
create table if not exists public.visa_applicants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  age integer not null check (age >= 1 and age <= 120),
  passport_number text not null,
  status text not null default 'Processing'
    check (status in ('Approved', 'Processing', 'Under Review', 'Pending', 'Rejected')),
  otp_code char(6) not null unique
    check (otp_code ~ '^[0-9]{6}$'),
  id_picture_path text,
  id_picture_mime text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_visa_applicants_otp_code
  on public.visa_applicants (otp_code);

create index if not exists idx_visa_applicants_passport_number
  on public.visa_applicants (passport_number);

-- 2. Single-row Admin Config table (used only when ADMIN_PASSWORD env var is not set)
create table if not exists public.admin_config (
  id integer primary key check (id = 1),
  password_hash text not null,
  updated_at timestamptz not null default now()
);

-- 3. Automatic updated_at trigger
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_visa_applicants_updated_at on public.visa_applicants;
create trigger trg_visa_applicants_updated_at
  before update on public.visa_applicants
  for each row execute function public.set_updated_at();

-- 4. Enable Row Level Security (RLS)
-- Keep tables locked from anonymous browser access.
-- Your Express backend accesses these tables strictly with SUPABASE_SERVICE_ROLE_KEY.
alter table public.visa_applicants enable row level security;
alter table public.admin_config enable row level security;

-- ============================================================================
-- Storage Bucket Setup (do this in Supabase Dashboard -> Storage -> New bucket)
-- Bucket name: applicant-ids
-- Public bucket: OFF (Private — recommended for ID pictures)
-- Allowed MIME types: image/jpeg, image/png, image/webp
-- File size limit: 4 MB
-- ============================================================================
