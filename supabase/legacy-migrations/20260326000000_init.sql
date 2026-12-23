-- MyanAnts AI Agent System — Initial Schema
-- Run in: Supabase Dashboard → SQL Editor
-- Or via: node scripts/setup-db.js

-- ── Extensions ────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── ENUM-like domains (used in check constraints) ─────────────────────────────

-- ── 1. service_types ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS service_types (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── 2. services ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS services (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type_id UUID REFERENCES service_types(id),
  name            TEXT NOT NULL,
  duration_hours  NUMERIC NOT NULL,
  tier            TEXT NOT NULL CHECK (tier IN ('standard', 'vip')),
  base_price      INTEGER NOT NULL,
  weekend_price   INTEGER,
  is_active       BOOLEAN DEFAULT true,
  payment_method  TEXT DEFAULT 'prepaid',
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- ── 3. addons ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS addons (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  price      INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── 4. workers ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  phone             TEXT NOT NULL,
  township          TEXT,
  branch            TEXT NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  employment_type   TEXT NOT NULL CHECK (employment_type IN ('part_time', 'full_time')),
  tier              TEXT NOT NULL CHECK (tier IN ('standard', 'vip')),
  work_status       TEXT DEFAULT 'available' CHECK (work_status IN ('available', 'on_job', 'off')),
  employment_status TEXT DEFAULT 'active' CHECK (employment_status IN ('active', 'inactive')),
  viber_id          TEXT,
  created_at        TIMESTAMPTZ DEFAULT now()
);

-- ── 5. worker_schedules ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS worker_schedules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id       UUID REFERENCES workers(id) ON DELETE CASCADE,
  week_start      DATE NOT NULL,
  available_days  TEXT[] NOT NULL,
  available_shifts TEXT[] DEFAULT ARRAY['morning', 'noon'],
  submitted_at    TIMESTAMPTZ DEFAULT now()
);

-- ── 6. customers ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  phone          TEXT NOT NULL UNIQUE,
  address        TEXT,
  township       TEXT,
  branch         TEXT CHECK (branch IN ('yangon', 'mandalay')),
  messenger_psid TEXT,
  notes          TEXT,
  created_at     TIMESTAMPTZ DEFAULT now()
);

-- ── 7. bookings ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number   TEXT UNIQUE NOT NULL,
  customer_id      UUID REFERENCES customers(id),
  service_id       UUID REFERENCES services(id),
  branch           TEXT NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  service_date     DATE NOT NULL,
  shift            TEXT NOT NULL CHECK (shift IN ('morning', 'noon')),
  team_size        INTEGER DEFAULT 1,
  status           TEXT DEFAULT 'pending' CHECK (status IN (
                     'pending', 'pending_assignment', 'assigned',
                     'in_progress', 'completed', 'cancelled'
                   )),
  base_price       INTEGER NOT NULL,
  addons_total     INTEGER DEFAULT 0,
  urgent_fee       INTEGER DEFAULT 0,
  holiday_fee      INTEGER DEFAULT 0,
  discount         INTEGER DEFAULT 0,
  total_price      INTEGER NOT NULL,
  cancellation_fee INTEGER DEFAULT 0,
  payment_method   TEXT DEFAULT 'prepaid',
  package_id       UUID,
  special_notes    TEXT,
  cancelled_at     TIMESTAMPTZ,
  cancelled_by     TEXT CHECK (cancelled_by IN ('customer', 'admin')),
  created_at       TIMESTAMPTZ DEFAULT now(),
  updated_at       TIMESTAMPTZ DEFAULT now()
);

-- ── 8. booking_assignments ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS booking_assignments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        UUID REFERENCES bookings(id) ON DELETE CASCADE,
  worker_id         UUID REFERENCES workers(id),
  is_lead           BOOLEAN DEFAULT false,
  assignment_status TEXT DEFAULT 'offered' CHECK (assignment_status IN (
                      'offered', 'accepted', 'rejected', 'completed', 'no_show'
                    )),
  offered_at        TIMESTAMPTZ,
  responded_at      TIMESTAMPTZ,
  details_sent_at   TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT now()
);

-- ── 9. customer_packages ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customer_packages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id        UUID REFERENCES customers(id),
  package_name       TEXT NOT NULL,
  service_id         UUID REFERENCES services(id),
  total_sessions     INTEGER NOT NULL,
  used_sessions      INTEGER DEFAULT 0,
  remaining_sessions INTEGER GENERATED ALWAYS AS (total_sessions - used_sessions) STORED,
  total_amount       INTEGER NOT NULL,
  validity_months    INTEGER NOT NULL,
  purchase_date      DATE NOT NULL,
  expiry_date        DATE NOT NULL,
  status             TEXT DEFAULT 'active' CHECK (status IN ('active', 'expired', 'fully_used')),
  created_at         TIMESTAMPTZ DEFAULT now()
);

-- ── 10. holidays ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS holidays (
  id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  year INTEGER NOT NULL
);

-- ── 11. booking_notes ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS booking_notes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  author     TEXT NOT NULL CHECK (author IN ('system', 'admin', 'ai_agent')),
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── 12. message_log ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS message_log (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel            TEXT NOT NULL CHECK (channel IN ('messenger', 'viber', 'sms')),
  direction          TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_id          TEXT NOT NULL,
  recipient_id       TEXT NOT NULL,
  message_text       TEXT,
  message_type       TEXT DEFAULT 'text' CHECK (message_type IN ('text', 'quick_reply', 'template')),
  related_booking_id UUID REFERENCES bookings(id),
  created_at         TIMESTAMPTZ DEFAULT now()
);

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_bookings_date       ON bookings(service_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status     ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_branch     ON bookings(branch);
CREATE INDEX IF NOT EXISTS idx_bookings_customer   ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_assignments_booking ON booking_assignments(booking_id);
CREATE INDEX IF NOT EXISTS idx_assignments_worker  ON booking_assignments(worker_id);
CREATE INDEX IF NOT EXISTS idx_schedules_worker_week ON worker_schedules(worker_id, week_start);
CREATE INDEX IF NOT EXISTS idx_customers_phone     ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_psid      ON customers(messenger_psid);
CREATE INDEX IF NOT EXISTS idx_message_log_sender  ON message_log(sender_id, channel);

-- ── updated_at trigger for bookings ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
CREATE TRIGGER trg_bookings_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Row Level Security ────────────────────────────────────────────────────────
ALTER TABLE service_types       ENABLE ROW LEVEL SECURITY;
ALTER TABLE services            ENABLE ROW LEVEL SECURITY;
ALTER TABLE addons              ENABLE ROW LEVEL SECURITY;
ALTER TABLE workers             ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_schedules    ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings            ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_packages   ENABLE ROW LEVEL SECURITY;
ALTER TABLE holidays            ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_notes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_log         ENABLE ROW LEVEL SECURITY;

-- Service catalog is readable publicly (for the AI agent to quote prices)
CREATE POLICY "service_types_public_read" ON service_types FOR SELECT USING (true);
CREATE POLICY "services_public_read"      ON services      FOR SELECT USING (true);
CREATE POLICY "addons_public_read"        ON addons        FOR SELECT USING (true);
CREATE POLICY "holidays_public_read"      ON holidays      FOR SELECT USING (true);

-- Admin full access (for authenticated admin users with role claim 'admin')
-- The service role key bypasses RLS automatically and does NOT need these policies.
-- These are for future admin dashboard sessions using Supabase Auth + JWT role claims.
CREATE POLICY "admin_all_bookings"  ON bookings             FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_workers"   ON workers              FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_customers" ON customers            FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_assignments" ON booking_assignments FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_schedules" ON worker_schedules      FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_packages"  ON customer_packages     FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_notes"     ON booking_notes         FOR ALL USING (auth.role() = 'admin');
CREATE POLICY "admin_all_messages"  ON message_log           FOR ALL USING (auth.role() = 'admin');
