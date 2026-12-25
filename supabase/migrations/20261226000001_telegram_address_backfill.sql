-- DEV draft only. Run after dev_schema_gaps and add_telegram_chat_id_to_customers.
alter table public.customers add column if not exists bus_stop text;

-- Only the last confirmed Telegram booking for this customer and chat is eligible.
-- Leave conflicting profile/default values untouched for manual review.
with latest as (
  select distinct on (c.id) c.id,
    nullif(trim(r.collected_fields_json->>'address'), '') as address,
    nullif(trim(r.collected_fields_json->>'township'), '') as township,
    nullif(trim(r.collected_fields_json->>'bus_stop'), '') as bus_stop
  from public.service_requests r
  join public.bookings b on b.id = r.booking_id and b.customer_id = r.customer_id
  join public.customers c on c.id = b.customer_id and c.telegram_chat_id = r.reply_channel_user_id
  where r.source_channel = 'telegram' and r.conversation_state = 'completed'
  order by c.id, b.created_at desc nulls last, b.id
), eligible as (
  update public.customers c set address = l.address, township = l.township, bus_stop = l.bus_stop
  from latest l
  where c.id = l.id and l.address is not null and l.township is not null and l.bus_stop is not null
    and coalesce(nullif(trim(c.address), ''), l.address) = l.address
    and coalesce(nullif(trim(c.township), ''), l.township) = l.township
    and coalesce(nullif(trim(c.bus_stop), ''), l.bus_stop) = l.bus_stop
    and not exists (
      select 1 from public.customer_addresses a where a.customer_id = c.id and a.is_default
        and (a.address <> l.address or coalesce(a.township, l.township) <> l.township
          or coalesce(a.bus_stop, l.bus_stop) <> l.bus_stop)
    )
  returning c.id, c.address, c.township, c.bus_stop
), filled as (
  update public.customer_addresses a set township = e.township, bus_stop = e.bus_stop
  from eligible e where a.customer_id = e.id and a.is_default
  returning a.customer_id
)
insert into public.customer_addresses(customer_id, address, township, bus_stop, is_default)
select id, address, township, bus_stop, true from eligible e
where not exists (select 1 from filled f where f.customer_id = e.id);
