do $$ begin if exists(select 1 from pg_tables where schemaname='public') then raise exception 'Requires an empty development project'; end if; end $$;
set local search_path=public,pg_temp;
CREATE TABLE IF NOT EXISTS service_types (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS addons (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  price      INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS worker_schedules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id       UUID REFERENCES workers(id) ON DELETE CASCADE,
  week_start      DATE NOT NULL,
  available_days  TEXT[] NOT NULL,
  available_shifts TEXT[] DEFAULT ARRAY['morning', 'noon'],
  submitted_at    TIMESTAMPTZ DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS bookings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number   TEXT UNIQUE NOT NULL,
  customer_id      UUID REFERENCES customers(id),
  service_id       UUID REFERENCES services(id),
  branch           TEXT NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  service_date     DATE NOT NULL,
  shift            TEXT NOT NULL CHECK (shift IN ('morning','noon','afternoon','full_day')),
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
  status             TEXT DEFAULT 'active' CHECK (status IN ('active','expired','fully_used','paused','cancelled')),
  created_at         TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS holidays (
  id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  year INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS booking_notes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  author     TEXT NOT NULL CHECK (author IN ('system', 'admin', 'ai_agent')),
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS message_log (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel            TEXT NOT NULL CHECK (channel IN ('messenger', 'viber', 'sms')),
  direction          TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_id          TEXT NOT NULL,
  recipient_id       TEXT NOT NULL,
  message_text       TEXT,
  message_type       TEXT DEFAULT 'text' CHECK (message_type IN ('text','quick_reply','template','attachment')),
  related_booking_id UUID REFERENCES bookings(id),
  created_at         TIMESTAMPTZ DEFAULT now()
);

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
ALTER TABLE workers
  ADD COLUMN IF NOT EXISTS gender TEXT DEFAULT 'female'
  CHECK (gender IN ('female', 'male'));

UPDATE workers SET gender = 'female' WHERE gender IS NULL;
ALTER TABLE customer_packages
  ADD COLUMN IF NOT EXISTS recurring_day   TEXT,
  ADD COLUMN IF NOT EXISTS recurring_shift TEXT,
  ADD COLUMN IF NOT EXISTS price_paid      INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS per_visit_price INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes           TEXT;


CREATE TABLE IF NOT EXISTS package_workers (
  id             UUID    DEFAULT gen_random_uuid() PRIMARY KEY,
  package_id     UUID    NOT NULL REFERENCES customer_packages(id) ON DELETE CASCADE,
  worker_id      UUID    NOT NULL REFERENCES workers(id),
  rotation_order INTEGER NOT NULL DEFAULT 1,
  UNIQUE(package_id, worker_id)
);

CREATE INDEX IF NOT EXISTS idx_package_workers_package_id
  ON package_workers(package_id);


CREATE INDEX IF NOT EXISTS idx_customer_packages_customer_status
  ON customer_packages(customer_id, status);
ALTER TABLE bookings
  ADD CONSTRAINT bookings_package_id_fkey
  FOREIGN KEY (package_id)
  REFERENCES customer_packages(id)
  ON DELETE SET NULL;
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_channel     TEXT,
  ADD COLUMN IF NOT EXISTS payment_ref         TEXT,
  ADD COLUMN IF NOT EXISTS payment_confirmed_at TIMESTAMPTZ;
CREATE TABLE service_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  source TEXT NOT NULL,
  source_channel TEXT,
  service_type TEXT,
  township TEXT,
  raw_message TEXT,
  status TEXT DEFAULT 'new',
  reply_channel TEXT,
  reply_channel_user_id TEXT,
  reply_window_expires_at TIMESTAMPTZ,
  fallback_phone TEXT,
  auto_process_tier TEXT,
  review_status TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  original_extracted_json JSONB,
  final_extracted_json JSONB,
  edit_delta_json JSONB,
  conversation_state TEXT DEFAULT 'new',
  collected_fields_json JSONB DEFAULT '{}',
  handoff_reason TEXT,
  ai_reply_count INTEGER DEFAULT 0,
  last_ai_reply_at TIMESTAMPTZ,
  is_bot_paused BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE request_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  request_id UUID REFERENCES service_requests(id),
  event_type TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  source TEXT,
  reason_code TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_request_events_request_id ON request_events(request_id);
CREATE INDEX idx_service_requests_status ON service_requests(status);
CREATE INDEX idx_service_requests_source ON service_requests(source);
CREATE TABLE ops_tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT NOT NULL,
  booking_id UUID,
  customer_id UUID,
  content TEXT,
  customer_phone TEXT,
  reason TEXT,
  status TEXT DEFAULT 'pending',
  completed_at TIMESTAMPTZ,
  completed_by UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_ops_tasks_status ON ops_tasks(status);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS worker_sms_sent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_sms_sent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS worker_sms_sent_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_sms_sent_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_gate_status TEXT NOT NULL DEFAULT 'pending';

CREATE OR REPLACE FUNCTION enforce_sms_before_complete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN

  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    IF NEW.worker_sms_sent IS NOT TRUE OR NEW.customer_sms_sent IS NOT TRUE THEN
      RAISE EXCEPTION 'SMS_GATE_BLOCKED: Cannot mark booking as completed. Both worker_sms_sent and customer_sms_sent must be true. Current: worker=%, customer=%', NEW.worker_sms_sent, NEW.customer_sms_sent
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_sms_before_complete ON bookings;
CREATE TRIGGER trg_enforce_sms_before_complete
  BEFORE UPDATE ON bookings
  FOR EACH ROW
  EXECUTE FUNCTION enforce_sms_before_complete();

COMMENT ON FUNCTION enforce_sms_before_complete IS 'P0.3: Blocks booking.status transition to completed if worker_sms_sent or customer_sms_sent is false';
CREATE TABLE IF NOT EXISTS order_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES workers(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (length(comment) <= 500),
  source text NOT NULL DEFAULT 'self_service'
    CHECK (source IN ('self_service', 'ops_call')),
  customer_phone text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_booking
  ON order_feedback(booking_id);

CREATE INDEX IF NOT EXISTS idx_feedback_worker_submitted
  ON order_feedback(worker_id, submitted_at DESC);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_token text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_sent_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_received_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_feedback_token
  ON bookings(feedback_link_token)
  WHERE feedback_link_token IS NOT NULL;





ALTER TABLE workers ADD COLUMN IF NOT EXISTS avg_rating numeric(3,2);
ALTER TABLE workers ADD COLUMN IF NOT EXISTS total_feedback_count integer DEFAULT 0;

CREATE OR REPLACE FUNCTION update_worker_rating_on_feedback()
RETURNS TRIGGER AS $$
BEGIN

  UPDATE workers
  SET avg_rating = (
        SELECT AVG(rating)::numeric(3,2)
        FROM order_feedback
        WHERE worker_id = NEW.worker_id
      ),
      total_feedback_count = (
        SELECT COUNT(*)
        FROM order_feedback
        WHERE worker_id = NEW.worker_id
      )
  WHERE id = NEW.worker_id;

  UPDATE bookings
  SET feedback_received_at = now()
  WHERE id = NEW.booking_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_worker_rating ON order_feedback;
CREATE TRIGGER trg_update_worker_rating
  AFTER INSERT ON order_feedback
  FOR EACH ROW
  EXECUTE FUNCTION update_worker_rating_on_feedback();

ALTER TABLE order_feedback ENABLE ROW LEVEL SECURITY;

alter table bookings add column payment_status text default 'pending_verification',
 add column worker_sms_sent_by uuid, add column customer_sms_sent_by uuid;
alter table workers add column payment_method text, add column payment_account text,
 add column total_shifts int default 0, add column total_earnings bigint default 0,
 add column streak_count int default 0, add column no_show_count int default 0;
alter table customer_packages add column cancel_reason text, add column cancel_notes text,
 add column cancelled_at timestamptz, add column paused_at timestamptz;
create table booking_addons (
 id uuid primary key default gen_random_uuid(), booking_id uuid not null references bookings on delete cascade,
 addon_id uuid references addons, addon_name text not null, addon_price int not null,
 quantity int not null default 1 check(quantity>0), created_at timestamptz default now());
create table customer_addresses (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references customers on delete cascade,
 label text, address text not null, township text, is_default boolean default false,
 contact_name text, contact_phone text, created_at timestamptz default now());
create table worker_complaints (
 id uuid primary key default gen_random_uuid(), booking_id uuid references bookings, worker_id uuid not null references workers,
 level int check(level between 1 and 3), description text, fine int default 0, status text, action_taken text,
 created_at timestamptz default now());
create table worker_feedback (
 id uuid primary key default gen_random_uuid(), booking_id uuid references bookings, worker_id uuid not null references workers,
 rating int check(rating between 1 and 5), notes text, created_at timestamptz default now());
create table worker_shifts (
 id uuid primary key default gen_random_uuid(), booking_id uuid references bookings, worker_id uuid not null references workers,
 scheduled_at timestamptz, arrived_at timestamptz, scheduled_hours numeric, actual_hours numeric, overtime_hours numeric,
 base_pay int default 0, overtime_pay int default 0, travel_allowance int default 0, bonus int default 0, fines int default 0,
 deductions int default 0, total_earning int default 0, status text, created_at timestamptz default now());
create table worker_payroll (
 id uuid primary key default gen_random_uuid(), worker_id uuid not null references workers, week_start date not null, week_end date,
 total_shifts int, total_hours numeric, base_pay int, overtime_pay int, travel_allowance int, bonus int, fines int, deductions int,
 total_pay int, avg_rating numeric, status text, payment_method text, payment_ref text, paid_at timestamptz,
 created_at timestamptz default now(), updated_at timestamptz default now(), unique(worker_id,week_start));
create table pricing_audit_log (
 id uuid primary key default gen_random_uuid(), entity_id uuid not null, entity_name text not null,
 entity_type text not null, old_price int, new_price int not null, reason text not null,
 changed_by uuid, changed_at timestamptz default now());
create table external_messages (
 id uuid primary key default gen_random_uuid(), channel text not null, external_message_id text not null unique,
 sender_handle text, text_body text, received_at timestamptz, direction text, message_type text, created_at timestamptz default now());
create table webhook_error_log (
 id uuid primary key default gen_random_uuid(), error_message text, error_stack text, event_data jsonb,
 created_at timestamptz default now());
create table feedback (
 id uuid primary key default gen_random_uuid(), order_number text unique not null, rating int check(rating between 1 and 5),
 comment text, worker_name text, tags text[], ip_address text, user_agent text, submitted_at timestamptz default now());
alter function public.update_updated_at() set search_path=public,pg_temp;
alter function public.update_worker_rating_on_feedback() set search_path=public,pg_temp;
alter function public.enforce_sms_before_complete() set search_path=public,pg_temp;

alter table public.service_types enable row level security;
revoke all on public.service_types from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.service_types to authenticated;
create policy dev_admin on public.service_types for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.services enable row level security;
revoke all on public.services from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.services to authenticated;
create policy dev_admin on public.services for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.addons enable row level security;
revoke all on public.addons from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.addons to authenticated;
create policy dev_admin on public.addons for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.workers enable row level security;
revoke all on public.workers from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.workers to authenticated;
create policy dev_admin on public.workers for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.worker_schedules enable row level security;
revoke all on public.worker_schedules from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.worker_schedules to authenticated;
create policy dev_admin on public.worker_schedules for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.customers enable row level security;
revoke all on public.customers from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.customers to authenticated;
create policy dev_admin on public.customers for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.bookings enable row level security;
revoke all on public.bookings from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.bookings to authenticated;
create policy dev_admin on public.bookings for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.booking_assignments enable row level security;
revoke all on public.booking_assignments from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.booking_assignments to authenticated;
create policy dev_admin on public.booking_assignments for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.customer_packages enable row level security;
revoke all on public.customer_packages from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.customer_packages to authenticated;
create policy dev_admin on public.customer_packages for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.holidays enable row level security;
revoke all on public.holidays from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.holidays to authenticated;
create policy dev_admin on public.holidays for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.booking_notes enable row level security;
revoke all on public.booking_notes from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.booking_notes to authenticated;
create policy dev_admin on public.booking_notes for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.message_log enable row level security;
revoke all on public.message_log from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.message_log to authenticated;
create policy dev_admin on public.message_log for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.package_workers enable row level security;
revoke all on public.package_workers from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.package_workers to authenticated;
create policy dev_admin on public.package_workers for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.service_requests enable row level security;
revoke all on public.service_requests from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.service_requests to authenticated;
create policy dev_admin on public.service_requests for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.request_events enable row level security;
revoke all on public.request_events from PUBLIC, anon, authenticated;
grant select, insert on public.request_events to authenticated;
create policy dev_admin on public.request_events for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.ops_tasks enable row level security;
revoke all on public.ops_tasks from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.ops_tasks to authenticated;
create policy dev_admin on public.ops_tasks for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.order_feedback enable row level security;
revoke all on public.order_feedback from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.order_feedback to authenticated;
create policy dev_admin on public.order_feedback for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.booking_addons enable row level security;
revoke all on public.booking_addons from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.booking_addons to authenticated;
create policy dev_admin on public.booking_addons for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.customer_addresses enable row level security;
revoke all on public.customer_addresses from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.customer_addresses to authenticated;
create policy dev_admin on public.customer_addresses for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.worker_complaints enable row level security;
revoke all on public.worker_complaints from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.worker_complaints to authenticated;
create policy dev_admin on public.worker_complaints for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.worker_feedback enable row level security;
revoke all on public.worker_feedback from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.worker_feedback to authenticated;
create policy dev_admin on public.worker_feedback for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.worker_shifts enable row level security;
revoke all on public.worker_shifts from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.worker_shifts to authenticated;
create policy dev_admin on public.worker_shifts for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.worker_payroll enable row level security;
revoke all on public.worker_payroll from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.worker_payroll to authenticated;
create policy dev_admin on public.worker_payroll for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.pricing_audit_log enable row level security;
revoke all on public.pricing_audit_log from PUBLIC, anon, authenticated;
grant select, insert on public.pricing_audit_log to authenticated;
create policy dev_admin on public.pricing_audit_log for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.external_messages enable row level security;
revoke all on public.external_messages from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.external_messages to authenticated;
create policy dev_admin on public.external_messages for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.webhook_error_log enable row level security;
revoke all on public.webhook_error_log from PUBLIC, anon, authenticated;
grant select, insert on public.webhook_error_log to authenticated;
create policy dev_admin on public.webhook_error_log for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');
alter table public.feedback enable row level security;
revoke all on public.feedback from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.feedback to authenticated;
create policy dev_admin on public.feedback for all to authenticated
using (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin')
with check (((select auth.jwt())->'app_metadata'->>'myanants_role')='dev_admin');





INSERT INTO service_types (id, name) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Maid Service')
ON CONFLICT DO NOTHING;



INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000001',
    '3hr Standard Cleaning',
    3,
    'standard',
    50000,
    NULL,   
    true
  )
ON CONFLICT DO NOTHING;


INSERT INTO services (id, service_type_id, name, duration_hours, tier, base_price, weekend_price, is_active) VALUES
  (
    '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000001',
    '3hr VIP Cleaning (Gold Standard)',
    3,
    'vip',
    75000,
    NULL,   
    true
  )
ON CONFLICT DO NOTHING;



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


INSERT INTO addons (id, name, price) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Tools Kit (အခြေခံ ပစ္စည်း)',           15000),
  ('20000000-0000-0000-0000-000000000002', 'Chemicals Kit (ဓာတုပစ္စည်း)',          25000),
  ('20000000-0000-0000-0000-000000000003', 'Full Pro-Kit (Tools + Chemicals)',     35000)
ON CONFLICT DO NOTHING;


;
