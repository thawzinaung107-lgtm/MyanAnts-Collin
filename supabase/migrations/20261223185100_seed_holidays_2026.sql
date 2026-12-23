-- Seed the 2026 Myanmar public holidays (same rows as supabase/seed.sql).
-- The holidays table is empty on the dev project, so the holiday fee never applies.
-- Idempotent: existing dates are left untouched.
--
-- Two dates are marked "(approx)" in the source list and should be confirmed
-- against the official 2026 calendar before production use.

insert into public.holidays (date, name, year) values
  ('2026-01-01', 'New Year Day',              2026),
  ('2026-01-04', 'Independence Day',           2026),
  ('2026-02-12', 'Union Day',                  2026),
  ('2026-03-02', 'Peasants Day',               2026),
  ('2026-03-27', 'Armed Forces Day',           2026),
  ('2026-04-13', 'Thingyan (Water Festival)',  2026),
  ('2026-04-14', 'Thingyan (Water Festival)',  2026),
  ('2026-04-15', 'Thingyan (Water Festival)',  2026),
  ('2026-04-16', 'Thingyan (Water Festival)',  2026),
  ('2026-04-17', 'Myanmar New Year',           2026),
  ('2026-05-01', 'Workers Day',                2026),
  ('2026-07-19', 'Martyrs Day',                2026),
  ('2026-10-17', 'Thadingyut (approx)',        2026),
  ('2026-11-14', 'Tazaungdaing (approx)',      2026),
  ('2026-11-30', 'National Day',               2026),
  ('2026-12-25', 'Christmas Day',              2026)
on conflict (date) do nothing;
