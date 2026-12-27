create table public.pricing_settings (
  key text primary key, label text not null, value_int integer,
  value_bool boolean, description text, updated_at timestamptz default now()
);
alter table public.pricing_settings enable row level security;
revoke all on public.pricing_settings from public, anon, authenticated;
grant select on public.pricing_settings to authenticated;
create policy dev_admin_read on public.pricing_settings for select to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
insert into public.pricing_settings (key,label,value_int,value_bool,description) values
('urgent_fee','Urgent fee',15000,null,'Same-day urgent surcharge'),
('holiday_fee','Holiday fee',15000,null,'Public holiday surcharge'),
('weekend_fee','Weekend fee',15000,null,'Weekend surcharge'),
('stack_weekend_fee_on_weekend_price','Stack weekend fee',null,false,'Add weekend fee when a service has an explicit weekend price'),
('survey_fee','Survey fee',35000,null,'Deep cleaning / renovation / repair survey fee'),
('overtime_standard_rate','Standard overtime',15000,null,'Standard overtime per hour'),
('overtime_vip_rate','VIP overtime',22000,null,'VIP overtime per hour')
on conflict (key) do nothing;
-- Nullable audit values support clearing an explicit weekend price.
alter table public.pricing_audit_log alter column new_price drop not null;
alter table public.pricing_audit_log alter column entity_id drop not null;
create function public.update_dynamic_price(p_type text, p_id text, p_value integer, p_reason text, p_user uuid)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare old_value integer; item_name text; item_id uuid;
begin
  if length(trim(coalesce(p_reason,''))) < 10 then raise exception 'Reason must be at least 10 characters'; end if;
  if p_value < 0 then raise exception 'Value must be nonnegative'; end if;
  if p_type = 'service_weekend' then
    item_id := p_id::uuid;
    select weekend_price, name into old_value, item_name from services where id=item_id for update;
    if not found then raise exception 'Service not found'; end if;
    update services set weekend_price=p_value where id=item_id;
  elsif p_type = 'setting' then
    if p_id not in ('urgent_fee','holiday_fee','weekend_fee','survey_fee','overtime_standard_rate','overtime_vip_rate','stack_weekend_fee_on_weekend_price') then raise exception 'Unknown setting'; end if;
    if p_value is null or (p_id='stack_weekend_fee_on_weekend_price' and p_value not in (0,1)) then raise exception 'Invalid value'; end if;
    select case when p_id='stack_weekend_fee_on_weekend_price' then value_bool::int else value_int end, label into old_value, item_name from pricing_settings where key=p_id for update;
    if not found then raise exception 'Setting not found'; end if;
    update pricing_settings set value_int=case when p_id='stack_weekend_fee_on_weekend_price' then null else p_value end,
      value_bool=case when p_id='stack_weekend_fee_on_weekend_price' then p_value::boolean else null end, updated_at=now() where key=p_id;
    item_name := item_name || ' (' || p_id || ')';
  else raise exception 'Invalid type'; end if;
  insert into pricing_audit_log(entity_id,entity_type,entity_name,old_price,new_price,reason,changed_by)
    values(item_id,p_type,item_name,old_value,p_value,trim(p_reason),p_user);
end $$;
revoke all on function public.update_dynamic_price(text,text,integer,text,uuid) from public, anon, authenticated;
grant execute on function public.update_dynamic_price(text,text,integer,text,uuid) to service_role;
