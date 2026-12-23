-- Dev schema gaps: columns the application reads or writes that no applied migration creates.
-- Additive and idempotent; safe to re-run. Nothing is dropped or renamed.
--
-- Expected by:
--   app/admin/actions.ts:2105,2122              services.display_order, addons.display_order  (/admin/pricing sort)
--   app/api/messenger/webhook/route.ts:973      customer_addresses.bus_stop                  (rebook prefill)
--   app/api/messenger/webhook/route.ts:897,900,1061,1064  customers.updated_at
--   app/api/messenger/webhook/route.ts:842      service_requests.booking_id
--   app/api/messenger/webhook/route.ts:1067     service_requests.customer_id

alter table public.services  add column if not exists display_order integer;
alter table public.addons    add column if not exists display_order integer;

alter table public.customer_addresses
  add column if not exists bus_stop text;

alter table public.customers
  add column if not exists updated_at timestamptz default now();

alter table public.service_requests
  add column if not exists booking_id  uuid references public.bookings(id)  on delete set null,
  add column if not exists customer_id uuid references public.customers(id) on delete set null;

-- Backfill display_order for rows that do not have one yet.
-- Services: 3hr before 8hr, standard before vip. Add-ons: cheapest first.
with ordered as (
  select id,
         row_number() over (
           order by duration_hours,
                    case tier when 'standard' then 0 else 1 end,
                    name
         ) as ord
  from public.services
  where display_order is null
)
update public.services s
   set display_order = o.ord
  from ordered o
 where s.id = o.id;

with ordered as (
  select id, row_number() over (order by price, name) as ord
  from public.addons
  where display_order is null
)
update public.addons a
   set display_order = o.ord
  from ordered o
 where a.id = o.id;
