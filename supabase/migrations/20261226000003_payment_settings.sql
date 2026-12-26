-- YELLOW ZONE DRAFT — DO NOT APPLY WITHOUT OWNER REVIEW.
-- Admin-editable payment details for Telegram and Messenger customer flows.

create table if not exists public.payment_settings (
  method text primary key check (method in ('MMQR', 'KBZ', 'CB', 'AYA')),
  display_name text not null,
  account_number text,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint payment_settings_account_number_digits check (
    account_number is null or account_number ~ '^[0-9]+$'
  )
);

insert into public.payment_settings (method, display_name, account_number, enabled)
values
  ('MMQR', 'MyanAnts Ygn (အသုံးအများဆုံး - Pay အားလုံးရ)', null, true),
  ('KBZ', 'KBZ Bank', '23151123900067901', true),
  ('CB', 'CB Bank', '0050600900026328', true),
  ('AYA', 'AYA Bank', '40037925406', true)
on conflict (method) do nothing;

alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from public, anon, authenticated;
grant select, insert, update, delete on public.payment_settings to authenticated;
create policy dev_admin on public.payment_settings for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
