create schema if not exists myanants_private;
revoke all on schema myanants_private from public, anon, authenticated;
create function myanants_private.sync_dev_admin() returns trigger
language plpgsql security invoker set search_path = '' as $body$
begin
  if lower(new.email) = 'thawzinaung107@gmail.com'
     and new.email_confirmed_at is not null and coalesce(new.is_anonymous, false) is false
     and new.deleted_at is null then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('myanants_role','dev_admin');
  elsif new.raw_app_meta_data ->> 'myanants_role' = 'dev_admin' then
    new.raw_app_meta_data := new.raw_app_meta_data - 'myanants_role';
  end if;
  return new;
end
$body$;
revoke all on function myanants_private.sync_dev_admin() from public, anon, authenticated;
grant usage on schema myanants_private to supabase_auth_admin;
grant execute on function myanants_private.sync_dev_admin() to supabase_auth_admin;
create trigger myanants_verified_dev_admin
before insert or update of email, email_confirmed_at, raw_app_meta_data, is_anonymous, deleted_at on auth.users
for each row execute function myanants_private.sync_dev_admin();;
