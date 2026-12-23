-- MyanAnts — Phase 1: Prepaid Package Schema Update
-- Run in: Supabase Dashboard → SQL Editor
-- Or via: node scripts/migrate-packages.js  (requires DATABASE_URL in .env.local)
--
-- SAFE: uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS throughout.
-- customer_packages table already has data — we ONLY ADD columns, never drop.
--
-- Investigation results (2026-03-28):
--   Existing columns: id, customer_id, package_name, service_id, total_sessions,
--                     used_sessions, remaining_sessions (generated), total_amount,
--                     validity_months, purchase_date, expiry_date, status, created_at
--   Missing (new):    recurring_day, recurring_shift, price_paid, per_visit_price, notes
--   package_workers:  does NOT exist → create below

-- ── Step 1: Add missing columns to customer_packages ─────────────────────────

ALTER TABLE customer_packages
  ADD COLUMN IF NOT EXISTS recurring_day   TEXT,
  ADD COLUMN IF NOT EXISTS recurring_shift TEXT,
  ADD COLUMN IF NOT EXISTS price_paid      INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_visit_price INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes           TEXT;

-- ── Step 2: Create package_workers table ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS package_workers (
  id             UUID    DEFAULT gen_random_uuid() PRIMARY KEY,
  package_id     UUID    NOT NULL REFERENCES customer_packages(id) ON DELETE CASCADE,
  worker_id      UUID    NOT NULL REFERENCES workers(id),
  rotation_order INTEGER NOT NULL DEFAULT 1,
  UNIQUE(package_id, worker_id)
);

CREATE INDEX IF NOT EXISTS idx_package_workers_package_id
  ON package_workers(package_id);

-- ── Step 3: Index on customer_packages(customer_id, status) ──────────────────

CREATE INDEX IF NOT EXISTS idx_customer_packages_customer_status
  ON customer_packages(customer_id, status);

-- ── Step 4: Seed test package + workers ──────────────────────────────────────
-- Uses real IDs from the database.
-- Customer:  ae5210fc-05fd-42a9-a23d-7d71e1dfbfb3  (Aung Paing)
-- Service:   10000000-0000-0000-0000-000000000002  (VIP Cleaning, vip, 3hr)
-- Workers:   7d19d4a3-4a29-45c0-8773-6c39f6dce23b  (သီတာဝင်း, vip)
--            8e427c1e-cb23-440d-bbb2-3e7e67d3352b  (ခင်မြတ်နိုး, standard)
--            33f58677-7a4f-484e-8263-c96a65d030a7  (မေဇင်, standard)
--
-- Only inserts if no active package already exists for this customer+service.

DO $$
DECLARE
  v_pkg_id UUID;
BEGIN
  -- Only seed once
  IF NOT EXISTS (
    SELECT 1 FROM customer_packages
    WHERE customer_id = 'ae5210fc-05fd-42a9-a23d-7d71e1dfbfb3'
      AND service_id  = '10000000-0000-0000-0000-000000000002'
      AND status      = 'active'
  ) THEN
    INSERT INTO customer_packages (
      customer_id,
      package_name,
      service_id,
      total_sessions,
      used_sessions,
      total_amount,
      validity_months,
      purchase_date,
      expiry_date,
      status,
      price_paid,
      per_visit_price,
      recurring_day,
      recurring_shift
    ) VALUES (
      'ae5210fc-05fd-42a9-a23d-7d71e1dfbfb3',
      'VIP 3hr x 10',
      '10000000-0000-0000-0000-000000000002',
      10,
      3,
      600000,
      4,
      CURRENT_DATE,
      CURRENT_DATE + INTERVAL '4 months',
      'active',
      600000,
      60000,
      'wednesday',
      'morning'
    )
    RETURNING id INTO v_pkg_id;

    -- Dedicated workers for this package
    INSERT INTO package_workers (package_id, worker_id, rotation_order) VALUES
      (v_pkg_id, '7d19d4a3-4a29-45c0-8773-6c39f6dce23b', 1),
      (v_pkg_id, '8e427c1e-cb23-440d-bbb2-3e7e67d3352b', 2),
      (v_pkg_id, '33f58677-7a4f-484e-8263-c96a65d030a7', 3);

    RAISE NOTICE 'Seeded test package: %', v_pkg_id;
  ELSE
    RAISE NOTICE 'Test package already exists — skipping seed';
  END IF;
END $$;

-- ── Verify ───────────────────────────────────────────────────────────────────
-- Run these to confirm after applying the migration:
--
-- SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_name = 'customer_packages' ORDER BY ordinal_position;
--
-- SELECT * FROM package_workers;
--
-- SELECT recurring_day, price_paid, per_visit_price FROM customer_packages
--   WHERE status = 'active';
