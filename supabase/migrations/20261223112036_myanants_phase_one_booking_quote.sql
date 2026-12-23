-- Private dev database only. All underlying tables retain their RLS policies.
create or replace function public.admin_quote(
  svc uuid, day_key date, workers integer, extras uuid[], prepaid boolean
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  s public.services%rowtype;
  weekend boolean := extract(isodow from day_key) >= 6;
  today boolean := day_key = (now() at time zone 'Asia/Yangon')::date;
  holiday text;
  is_holiday boolean;
  unit_price int;
  first_fee int;
  additional int;
  urgent int;
  holiday_fee int;
  added int;
  items jsonb;
begin
  if day_key is null or workers is null or workers not between 1 and 4 or extras is null or prepaid is null then
    raise exception 'Invalid quote' using errcode='22023';
  end if;
  select * into strict s from public.services where id=svc and is_active;
  select name into holiday from public.holidays where date=day_key limit 1;
  is_holiday := found;
  select coalesce(sum(price),0), coalesce(jsonb_agg(jsonb_build_object('id', id, 'name',name,'price',price)),'[]')
    into added,items from public.addons where id=any(extras);
  if jsonb_array_length(items) <> cardinality(extras) then
    raise exception 'Unknown or duplicate add-on' using errcode='22023';
  end if;
  unit_price := case when weekend then coalesce(s.weekend_price,s.base_price) else s.base_price end;
  first_fee := case when prepaid then 0 else unit_price end;
  additional := (workers-1)*unit_price;
  urgent := case when today then 15000 else 0 end;
  holiday_fee := case when is_holiday then 15000 else 0 end;
  return jsonb_build_object(
    'is_weekend',weekend,'is_holiday',is_holiday,'is_same_day',today,'holiday_name',holiday,
    'service_name',s.name,'service_duration_hours',s.duration_hours,'items',items,
    'breakdown',jsonb_build_object(
      'service_fee',first_fee,'second_worker_fee',additional,'addon_fees',added,
      'holiday_fee',holiday_fee,'urgent_fee',urgent,'total', first_fee+additional+urgent+holiday_fee+added,
      'day_type',case when is_holiday then 'holiday' when weekend then 'weekend' else 'weekday' end,
      'fee_label',case when is_holiday then 'ရုံးပိတ်ရက် အပိုကြေး' else '' end));
end $$;

create or replace function public.create_admin_booking(draft jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  svc uuid := (draft->>'serviceId')::uuid;
  pkg uuid := nullif(draft->>'packageId','none')::uuid;
  service_day date := (draft->>'date')::date;
  staff int := (draft->>'teamSize')::int;
  extras uuid[] := array(select jsonb_array_elements_text(draft->'addonIds')::uuid);
  customer uuid;
  bid uuid;
  q jsonb;
  fees jsonb;
  prefix text := 'MA-'||to_char(service_day,'YYYYMMDD')||'-';
  seq text;
  slot text := draft->>'shift';
  mobile text := nullif(btrim(draft->>'phone'),'');
  channel text := nullif(btrim(draft->>'paymentChannel'),'');
  local_now timestamp := now() at time zone 'Asia/Yangon';
begin
  if mobile is null or channel is null or service_day < local_now::date or
     (service_day=local_now::date and local_now::time >= time '13:00') then
    raise exception 'Invalid booking details or date' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(872001,service_day-date '2000-01-01');
  q := public.admin_quote(svc,service_day,staff,extras,pkg is not null);
  fees := q->'breakdown';
  if (fees->>'total')::int is distinct from (draft->>'totalPrice')::int then
    raise exception 'Price changed' using errcode='22023';
  end if;
  if (q->>'service_duration_hours')::int=8 then
    slot := 'full_day';
    if service_day + time '09:00' < local_now + interval '48 hours' then
      raise exception '48 hours notice required' using errcode='22023';
    end if;
  elsif slot is null or slot not in ('morning','noon') then
    raise exception 'Invalid shift' using errcode='22023';
  end if;
  insert into public.customers as c(name, phone,township,address,branch)
    values(coalesce(nullif(draft->>'customerName',''),'Admin Customer'),mobile,
           nullif(draft->>'township',''),nullif(draft->>'address',''),draft->>'branch')
    on conflict(phone) do update set township=coalesce(excluded.township,c.township),address=coalesce(excluded.address,c.address)
    returning id into customer;
  if nullif(draft->>'addressLabel','') is not null and nullif(draft->>'address','') is not null then
    update public.customer_addresses set is_default=false where customer_id=customer and is_default;
    insert into public.customer_addresses(customer_id,label,address,township,is_default)
      values(customer,draft->>'addressLabel',draft->>'address',nullif(draft->>'township',''),true);
  end if;
  if pkg is not null then
    perform 1 from public.customer_packages p where p.id=pkg and p.customer_id=customer and p.service_id=svc
      and p.status='active' and p.expiry_date>=service_day and p.remaining_sessions>0 for update;
    if not found then raise exception 'Package unavailable' using errcode='22023'; end if;
    -- Session usage is posted at completion. Include outstanding reservations.
    if (select count(*) from public.bookings where package_id=pkg and status not in ('completed','cancelled'))
      >= (select remaining_sessions from public.customer_packages where id=pkg) then
      raise exception 'Package fully reserved' using errcode='22023';
    end if;
  end if;
  select (coalesce(max(split_part(booking_number,'-',3)::bigint),0)+1)::text into seq
    from public.bookings where booking_number ~ ('^'||prefix||'[0-9]+$');
  seq := prefix || lpad(seq,greatest(3,length(seq)),'0');
  insert into public.bookings(booking_number,customer_id,service_id,branch,service_date,shift,team_size,status,
    base_price,addons_total,urgent_fee,holiday_fee,discount,total_price,payment_method,package_id,
    special_notes,payment_channel,payment_ref,payment_confirmed_at,payment_status)
  values(seq,customer,svc,draft->>'branch',service_day,slot,staff,'pending_assignment',
    (fees->>'service_fee')::int+(fees->>'second_worker_fee')::int,(fees->>'addon_fees')::int,
    (fees->>'urgent_fee')::int,(fees->>'holiday_fee')::int,0,(fees->>'total')::int,
    case when pkg is null then 'prepaid' else 'package' end,pkg,
    nullif(draft->>'specialNotes',''),channel,nullif(draft->>'paymentRef',''),now(),'confirmed')
  returning id into bid;
  insert into public.booking_addons(booking_id,addon_id,addon_name,addon_price,quantity)
    select bid,id,name,price,1 from jsonb_to_recordset(q->'items') as a(id uuid,name text,price int);
  insert into public.service_requests(id,source,service_type,township,status)
    values(bid,'admin_booking',q->>'service_name',draft->>'township','confirmed');
  insert into public.request_events(request_id,event_type,actor_type,actor_id,source,metadata)
    values(bid,'request_created','admin',auth.uid()::text,'admin_booking',jsonb_build_object('booking_number',seq));
  return jsonb_build_object('bookingNumber',seq,'bookingId',bid,'customerId',customer);
end $$;
revoke execute on function public.admin_quote(uuid,date,integer,uuid[],boolean), public.create_admin_booking(jsonb) from public, anon;
grant execute on function public.admin_quote(uuid,date,integer,uuid[],boolean), public.create_admin_booking(jsonb) to authenticated;
;
