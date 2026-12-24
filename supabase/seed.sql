-- MyanAnts Seed Data
-- Inserts: 1 service type + top 5 services + 3 add-ons
-- All prices in MMK as per CLAUDE.md pricing table

-- ── Service Type: Maid Service ────────────────────────────────────────────────
INSERT INTO service_types (id, name) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Maid Service')
ON CONFLICT DO NOTHING;

-- ── Top 5 Services ────────────────────────────────────────────────────────────
-- 1. 3hr Standard — B-Player / Certified Partner
INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000001',
    '3hr Standard Cleaning',
    3,
    'standard',
    50000,
    NULL,   -- same price on weekends for 3hr
    true
  )
ON CONFLICT DO NOTHING;

-- 2. 3hr VIP / Gold Standard — A-Player / Gold Partner
INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000001',
    '3hr VIP Cleaning (Gold Standard)',
    3,
    'vip',
    75000,
    NULL,   -- same price on weekends for 3hr
    true
  )
ON CONFLICT DO NOTHING;

-- 3. 8hr Standard — weekday base_price=110,000 / weekend_price=135,000
--    One row covers both. Booking logic picks base_price (Mon–Fri) or weekend_price (Sat/Sun/holiday).
INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000001',
    '8hr Standard Cleaning',
    8,
    'standard',
    110000,
    135000,
    true
  )
ON CONFLICT DO NOTHING;

-- 4. 8hr VIP / Gold Standard — A-Player exclusive, all days
INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001',
    '8hr VIP Cleaning (Gold Standard)',
    8,
    'vip',
    160000,
    160000,
    true
  )
ON CONFLICT DO NOTHING;

-- ── Add-ons ───────────────────────────────────────────────────────────────────
INSERT INTO addons (id, name, price) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Tools Kit (အခြေခံ ပစ္စည်း)',           12000),
  ('20000000-0000-0000-0000-000000000002', 'Chemicals Kit (ဓာတုပစ္စည်း)',          21000),
  ('20000000-0000-0000-0000-000000000003', 'Full Pro-Kit (Tools + Chemicals)',     30000)
ON CONFLICT DO NOTHING;

-- ── 2026 Myanmar Public Holidays ──────────────────────────────────────────────
INSERT INTO holidays (date, name, year) VALUES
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
ON CONFLICT (date) DO NOTHING;
