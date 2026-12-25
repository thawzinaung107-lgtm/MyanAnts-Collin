-- DEV draft. Keep customer choice separate from the channel verified by ops.
alter table public.bookings
  add column if not exists telegram_payment_method text
    check (telegram_payment_method in ('MMQR', 'KBZ', 'CB', 'AYA', 'Cash')),
  add column if not exists payment_slip_path text;

-- Server-only writes and temporary signed reads. Never make an existing public bucket eligible.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-slips', 'payment-slips', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from storage.buckets where id = 'payment-slips' and public is not false) then
    raise exception 'payment-slips must be a private bucket';
  end if;
end $$;
