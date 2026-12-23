# CLAUDE.md — MyanAnts AI Agent System Specification

> **Version:** 1.0
> **Last Updated:** 2026-03-26
> **Author:** Collin (Aung Paing) — Founder & Solo Operator
> **Purpose:** Single source of truth for building Messenger AI Booking Agent, Viber Worker Bot, and Admin Dashboard

---

## 1. Business Overview

### Company Profile
- **Brand:** မြန်အံ့ (MyanAnts) — Myanmar's leading home cleaning service
- **Founded:** 2017
- **Age:** 8+ years in operation
- **Total Customers Served:** 100,000+
- **Monthly Active Customers:** Thousands
- **Daily Order Volume:** 10–20 jobs/day (Yangon + Mandalay combined)

### Branches
| Branch | Location | Worker Type | Worker Count |
|--------|----------|-------------|--------------|
| Yangon | Main operations | Part-time (အချိန်ပိုင်း) | ~15 |
| Mandalay | Secondary | Full-time only | ~10 |

### Team Structure
- **Collin (Aung Paing):** Founder — strategy & oversight only (auto-pilot model)
- **Branch Manager(s):** Day-to-day operations, order management, worker assignment
- **Workers (Maids):** All female. Yangon = part-time (stay at home, called per job). Mandalay = full-time
- **No dedicated sales team** — bookings come inbound via Messenger/phone

### Operating Hours & Shifts
| Shift | Time |
|-------|------|
| Morning Shift | 9:00 AM – 12:00 PM |
| Noon Shift | 2:00 PM – 5:00 PM |

---

## 2. Service Catalog — Complete Pricing

### 2.1 Single Services (တစ်ကြိမ်ချင်း)

| Service | Duration | Price (MMK) | Notes |
|---------|----------|-------------|-------|
| Standard Cleaning | 3 hr | 45,000 | B-Player / Certified Partner |
| VIP Cleaning (Gold Standard) | 3 hr | 65,000 | A-Player / Gold Partner. "Gold Standard Promise" included |
| All-Day Standard (Weekday) | 8 hr | 100,000 | Mon–Fri only |
| All-Day Standard (Weekend/Peak) | 8 hr | 120,000 | Sat, Sun, public holidays |
| All-Day VIP (Gold Standard) | 8 hr | 140,000 | A-Player / Gold Partner exclusive |

### 2.2 Team Services (အဖွဲ့လိုက်) — 2nd person gets 20% discount

| Service | Duration | Price (MMK) | Breakdown |
|---------|----------|-------------|-----------|
| 2-Person Standard | 3 hr | 81,000 | 45,000 + 36,000 |
| 2-Person VIP | 3 hr | 117,000 | 65,000 + 52,000 |
| 2-Person All-Day Standard (Weekday) | 8 hr | 180,000 | 100,000 + 80,000 |
| 2-Person All-Day Standard (Weekend) | 8 hr | 216,000 | 120,000 + 96,000 |
| 2-Person All-Day VIP | 8 hr | 252,000 | 140,000 + 112,000 |

### 2.3 Prepaid Packages (ကြိုတင်ငွေပေးချေ)

| Package | Times | Price (MMK) | Per Session | Validity |
|---------|-------|-------------|-------------|----------|
| 3hr Standard (10x) | 10 | 420,000 | 42,000 | 4 months |
| 3hr Standard (30x) | 30 | 1,140,000 | 38,000 | 12 months |
| 3hr VIP (10x) | 10 | 600,000 | 60,000 | 4 months |
| 3hr VIP (30x) | 30 | 1,650,000 | 55,000 | 12 months |
| 8hr Standard Weekday (10x) | 10 | 950,000 | 95,000 | 6 months |
| 8hr VIP (10x) | 10 | 1,300,000 | 130,000 | 6 months |

### 2.4 Add-ons & Fees

| Item | Price (MMK) | Notes |
|------|-------------|-------|
| Tools Kit (အခြေခံ ပစ္စည်း) | 12,000 | Basic cleaning tools |
| Chemicals Kit (ဓာတုပစ္စည်း) | 21,000 | Chemical supplies |
| Full Pro-Kit (Tools + Chemicals) | 30,000 | Combo — saves 3,000 |
| Weekend Fee (စနေ/တနင်္ဂနွေ) | 10,000 | Saturday & Sunday surcharge (on top of weekend_price) |
| Public Holiday Fee (ရုံးပိတ်ရက်) | 10,000 | Government public holidays (on top of weekend_price) |
| Urgent Fee (Same-day) | 10,000 | Same-day booking surcharge (stacks with weekend/holiday fee) |
| Cancellation Fee (Same-day) | Standard: 15,000 / VIP: 22,000 | First hour rate charged |

### 2.5 Pricing Rules
- **Yangon & Mandalay: Same pricing** — no zone/township price difference
- **No 2-hour service** — minimum is 3 hours
- **Weekday (Mon–Fri, NOT a public holiday):** use `base_price` — no extra fee
- **Weekend (Sat/Sun, NOT a public holiday):** use `weekend_price` + **10,000 ကျပ် weekend fee**
- **Public Holiday (any day of week):** use `weekend_price` + **10,000 ကျပ် holiday fee**
- **Weekend + Holiday overlap** (e.g., holiday falls on Saturday): `weekend_price` + **10,000 ကျပ် ONCE** (not doubled; holiday label takes priority)
- **Same-day / Urgent booking:** +**10,000 ကျပ်** additional (stacks on top of any weekend/holiday fee)
- **Team pricing (1–4 workers):** Worker 1 = full service price. Workers 2–4 = 80% each (20% off). Formula: `service_price + (worker_count − 1) × (service_price × 80%)`
- **Package customers** typically book in advance (regular/recurring)
- **Cancellation fee:** first hour rate — Standard 15,000 / VIP 22,000 (same-day cancellations only)

---

## 3. Booking Flow (Customer Side)

### 3.1 Current Flow (Phone/Messenger → Manual)

```
Customer contacts via Messenger/Phone
    ↓
Agent receives message
    ↓
Identify: Service type + Date + Time + Area
    ↓
Check worker availability (manual — phone call to workers)
    ↓
Quote price to customer
    ↓
Customer confirms → Agent creates order in backend system
    ↓
Order status = Pending
```

### 3.2 Target Flow (AI Agent — Messenger)

```
Customer messages MyanAnts Messenger page
    ↓
AI Agent greets + identifies intent:
  → Booking: extract service, date, time, area
  → Inquiry: answer from catalog
  → Complaint/Other: flag for human handoff
    ↓
[Booking Intent]
AI checks available slots (Supabase query)
    ↓
Presents price quote + available times (quick reply buttons)
    ↓
Customer selects time + confirms
    ↓
AI creates booking in Supabase (status: pending_assignment)
    ↓
Admin gets real-time notification on dashboard
```

### 3.3 Key Customer Rules
- Customer can cancel **1 day ahead** — no fee
- Same-day cancellation = cancellation fee applies (Standard: 15,000 / VIP: 22,000)
- Reschedule = 1 day ahead, no fee. Same-day = treated as cancel + new booking
- Customer sees: service type, price, date, time, worker first name (day-of only)
- Customer **never** sees: worker phone number, worker full details, internal pricing

---

## 4. Worker Assignment Flow

### 4.1 Current Flow (Manual)

```
Order confirmed in system
    ↓
Manager reviews orders (between 12:00 PM – 3:00 PM daily)
    ↓
Manager calls worker by phone:
  "မနက်ဖြန် ၃ နာရီ standard ဆိုင်းပါတယ်, [Township] မှာ, သွားနိုင်လား?"
    ↓
Worker accepts → Manager assigns in backend system
Worker rejects → Manager calls next available worker
    ↓
Backend system sends SMS to assigned worker (currently broken — awaiting fix)
    ↓
Day-of at 5:30 PM: SMS sent to BOTH worker AND customer with full details
```

### 4.2 Target Flow (Viber Bot)

```
Booking status = pending_assignment
    ↓
System identifies available worker (skill match, area, schedule)
    ↓
Viber DM to worker (Stage 1 info only):
  "မနက်ဖြန် ၉:၀၀ AM, ၃ နာရီ Standard, [Township]။ OK သွားမယ် / မရဘူး"
    ↓
Worker taps "OK သွားမယ်" → booking status = assigned
Worker taps "မရဘူး" → system tries next worker
    ↓
Day-of at 5:30 PM → Viber DM to worker with full details (Stage 3)
Day-of at 5:30 PM → SMS/Messenger to customer with worker info
```

### 4.3 Info Gating Rules (CRITICAL — Privacy & Security)

| Stage | Timing | Worker Sees | Worker Does NOT See |
|-------|--------|-------------|---------------------|
| Stage 1: Assignment offer | When job is offered | Date, time, service type, area (township level) | Address, customer phone, customer name, price |
| Stage 2: Assignment confirmed | After worker accepts | + Township confirmed | Full address, customer phone |
| Stage 3: Day-of release | 5:30 PM day before service | + Full address, customer phone, special notes | Other workers' info, total price paid by customer |

**Hard Rules:**
- Worker NEVER sees: customer full name before day-of, total price, other workers' assignments
- Each worker gets ONLY their own job info — all communication is 1:1 DM, NO group messages
- Customer phone number is only revealed at 5:30 PM the day before

### 4.4 Worker No-Show Handling
- If assigned worker no-shows → **immediately assign another available worker**
- Manager handles escalation directly
- Customer is notified of replacement if timing allows
- Repeat no-show workers are flagged for review

### 4.5 Weekly Availability Collection (Target — Viber Bot)
- **Every Sunday 6:00 PM:** Bot DMs each worker asking for next week's availability
- Worker replies with available days → saved to schedule table
- This replaces current manual phone-call availability checking

---

## 5. Admin Operations

### 5.1 Current Backend System (backend.myanants.com)

**Navigation Structure (from screenshots):**

```
Dashboard
├── Order List History
├── Product Management
│   ├── Service Types (4): Deep Cleaning, Home Service, Maid Service, Survey Service
│   └── Services (11): 3hr Normal Standard, 3hr VIP, 8hr Normal Standard,
│       After Party Cleaning, Carpet Cleaning, Ironing, Laundry,
│       Move-in/Move-out, Normal Maid Service, Office Cleaning, +1 more
├── Order Management
│   ├── Orders (all orders — main list)
│   ├── Deep Cleaning Orders
│   ├── Unassigned Orders (Pending status, need worker assignment)
│   └── Assigned Orders (Accepted status, worker assigned)
├── Package Management
│   ├── Packages (2): 3hr Normal 10-time, 3hr VIP 10-time
│   ├── Purchased Packages (customer purchases)
│   └── Package Orders (bookings from packages)
├── Survey Management
│   ├── Survey Services (5 types)
│   ├── Survey Orders
│   └── Survey History
├── Employee Management
│   ├── Maids (worker list — name, phone, township, work status, employment status)
│   ├── Leaves
│   └── Providers
├── Customer Management
└── Settings
```

### 5.2 Known System Issues (from Manager conversation)
1. **UI/UX is poor** — "ညီမတို့ နေရာက စဥ်းစားပေးထားတာ မဟုတ်ဘူး" — not designed from operator's perspective
2. **SMS not working** — backend SMS integration broken, awaiting permission/fix
3. **Price resets on server restart** — when server goes down, prices revert to developer defaults instead of keeping manager-set prices. This is a critical data persistence bug
4. **No urgent fee in system** — urgent fees are collected manually via Viber, not through backend
5. **Quantity field not editable** — once set, cannot be changed in order form
6. **Multi-step order creation** — improved from old system (was 4+ steps, now ~2 steps) but still not optimal
7. **No customer-facing confirmation system** — current confirmation flow to customer is unclear/broken
8. **Worker assignment is fully manual** — manager must phone each worker, then manually assign in system

### 5.3 Daily Admin Workflow
1. **Morning:** Review incoming orders from overnight/early bookings
2. **12:00 PM – 3:00 PM:** Assign workers for next-day jobs (call workers, assign in system)
3. **5:30 PM:** System sends SMS to workers and customers with full details (currently manual/broken)
4. **Ongoing:** Handle cancellations, reschedules, complaints, urgent requests

---

## 6. Edge Cases & Business Rules

### Cancellation
- **1 day ahead:** Free cancellation for both customer and worker
- **Same-day by customer:** Cancellation fee applies (Standard: 15,000 / VIP: 22,000 — first hour rate)
- **Same-day by worker:** Manager immediately assigns replacement worker

### Urgent/Same-Day Booking
- Allowed with 10,000 MMK urgent fee
- Currently collected via Viber (outside system)
- Target: system should auto-detect same-day booking and add urgent fee

### Double Booking Prevention
- System must check worker schedule before assignment
- One worker = one job per shift (morning OR noon, not both unless 8hr)
- Package customers who pre-book get priority over single bookings

### After-Hours Booking
- AI agent can accept bookings 24/7 via Messenger
- Assignment happens during business hours only (12 PM – 3 PM window)
- If customer books for tomorrow after 3 PM cutoff → may not get confirmed until day-of

### Holiday Handling
- Public holidays → use weekend_price + 10,000 ကျပ် holiday fee (regardless of day of week)
- Weekends (Sat/Sun) → use weekend_price + 10,000 ကျပ် weekend fee
- Weekend + Holiday overlap → fee is 10,000 ONCE (not doubled); holiday label takes priority
- System must maintain a holiday calendar (Myanmar government holidays)

### Package Booking Rules
- Package customers pre-purchase sessions (e.g., 10x or 30x)
- Each booking deducts from their balance
- Package validity periods: 4 months (10x), 6 months (8hr), 12 months (30x)
- Package orders appear in Package Orders section, not regular Orders

---

## 7. Supabase Schema (Draft)

### Tables

```sql
-- Service types (top-level categories)
CREATE TABLE service_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,                    -- e.g., 'Maid Service', 'Deep Cleaning Service'
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Services (specific offerings under each type)
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type_id UUID REFERENCES service_types(id),
  name TEXT NOT NULL,                    -- e.g., '3 hour normal standard'
  duration_hours NUMERIC NOT NULL,       -- 3 or 8
  tier TEXT NOT NULL CHECK (tier IN ('standard', 'vip')),
  base_price INTEGER NOT NULL,           -- in MMK
  weekend_price INTEGER,                 -- NULL if same as base
  is_active BOOLEAN DEFAULT true,
  payment_method TEXT DEFAULT 'prepaid',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Add-on services
CREATE TABLE addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,                    -- 'Tools Kit', 'Chemicals Kit', 'Full Pro-Kit'
  price INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Workers (maids)
CREATE TABLE workers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  township TEXT,
  branch TEXT NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  employment_type TEXT NOT NULL CHECK (employment_type IN ('part_time', 'full_time')),
  tier TEXT NOT NULL CHECK (tier IN ('standard', 'vip')),  -- A-Player=vip, B-Player=standard
  work_status TEXT DEFAULT 'available' CHECK (work_status IN ('available', 'on_job', 'off')),
  employment_status TEXT DEFAULT 'active' CHECK (employment_status IN ('active', 'inactive')),
  viber_id TEXT,                         -- for Viber bot DM
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Worker weekly schedule
CREATE TABLE worker_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID REFERENCES workers(id),
  week_start DATE NOT NULL,             -- Monday of the week
  available_days TEXT[] NOT NULL,        -- ['mon', 'tue', 'wed', ...]
  available_shifts TEXT[] DEFAULT ARRAY['morning', 'noon'],
  submitted_at TIMESTAMPTZ DEFAULT now()
);

-- Customers
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  address TEXT,
  township TEXT,
  branch TEXT CHECK (branch IN ('yangon', 'mandalay')),
  messenger_psid TEXT,                   -- Facebook Messenger Page-Scoped ID
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Bookings (core order table)
CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number TEXT UNIQUE NOT NULL,   -- human-readable: MA-20260326-001
  customer_id UUID REFERENCES customers(id),
  service_id UUID REFERENCES services(id),
  branch TEXT NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  service_date DATE NOT NULL,
  shift TEXT NOT NULL CHECK (shift IN ('morning', 'noon')),  -- 9-12 or 2-5
  team_size INTEGER DEFAULT 1,           -- 1 or 2
  status TEXT DEFAULT 'pending' CHECK (status IN (
    'pending',              -- order created, no worker yet
    'pending_assignment',   -- confirmed, waiting for worker
    'assigned',             -- worker accepted
    'in_progress',          -- worker on site
    'completed',            -- job done
    'cancelled'             -- cancelled by customer or admin
  )),
  base_price INTEGER NOT NULL,
  addons_total INTEGER DEFAULT 0,
  urgent_fee INTEGER DEFAULT 0,
  holiday_fee INTEGER DEFAULT 0,
  discount INTEGER DEFAULT 0,
  total_price INTEGER NOT NULL,
  cancellation_fee INTEGER DEFAULT 0,
  payment_method TEXT DEFAULT 'prepaid',
  package_id UUID,                       -- NULL if single booking
  special_notes TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,                     -- 'customer' or 'admin'
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Booking-Worker assignment (supports team of 2)
CREATE TABLE booking_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id),
  worker_id UUID REFERENCES workers(id),
  is_lead BOOLEAN DEFAULT false,         -- team leader for 2-person jobs
  assignment_status TEXT DEFAULT 'offered' CHECK (assignment_status IN (
    'offered',     -- DM sent to worker
    'accepted',    -- worker said OK
    'rejected',    -- worker said no
    'completed',   -- job done
    'no_show'      -- worker didn't show up
  )),
  offered_at TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  details_sent_at TIMESTAMPTZ,           -- when Stage 3 info was released (5:30 PM)
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Prepaid packages (purchased by customer)
CREATE TABLE customer_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id),
  package_name TEXT NOT NULL,
  service_id UUID REFERENCES services(id),
  total_sessions INTEGER NOT NULL,
  used_sessions INTEGER DEFAULT 0,
  remaining_sessions INTEGER GENERATED ALWAYS AS (total_sessions - used_sessions) STORED,
  total_amount INTEGER NOT NULL,
  validity_months INTEGER NOT NULL,
  purchase_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'expired', 'fully_used')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Holiday calendar
CREATE TABLE holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,                    -- e.g., 'Thingyan', 'Independence Day'
  year INTEGER NOT NULL
);

-- Internal notes / activity log
CREATE TABLE booking_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id),
  author TEXT NOT NULL,                  -- 'system', 'admin', 'ai_agent'
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Customer saved addresses (multiple addresses per customer)
CREATE TABLE customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'အိမ်',        -- e.g. 'အိမ်', 'ရုံး', 'မိဘအိမ်'
  address TEXT NOT NULL,
  township TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  contact_name TEXT,                          -- optional third-party contact
  contact_phone TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Message log (Messenger + Viber)
CREATE TABLE message_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('messenger', 'viber', 'sms')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_id TEXT NOT NULL,               -- PSID or Viber ID
  recipient_id TEXT NOT NULL,
  message_text TEXT,
  message_type TEXT DEFAULT 'text',      -- 'text', 'quick_reply', 'template'
  related_booking_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### Row Level Security (RLS)
```sql
-- Admin: full access
CREATE POLICY admin_all ON bookings FOR ALL USING (auth.role() = 'admin');
CREATE POLICY admin_all ON workers FOR ALL USING (auth.role() = 'admin');
CREATE POLICY admin_all ON customers FOR ALL USING (auth.role() = 'admin');

-- No public access to any table
-- API access only through service role key (server-side)
```

### Key Indexes
```sql
CREATE INDEX idx_bookings_date ON bookings(service_date);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_branch ON bookings(branch);
CREATE INDEX idx_bookings_customer ON bookings(customer_id);
CREATE INDEX idx_assignments_booking ON booking_assignments(booking_id);
CREATE INDEX idx_assignments_worker ON booking_assignments(worker_id);
CREATE INDEX idx_schedules_worker_week ON worker_schedules(worker_id, week_start);
CREATE INDEX idx_customers_phone ON customers(phone);
CREATE INDEX idx_customers_psid ON customers(messenger_psid);
```

---

## 8. AI Agent System Prompt (Messenger Bot)

### Personality & Tone
- **Name:** MyanAnts Assistant (မြန်အံ့ လက်ထောက်)
- **Language:** Myanmar Unicode primary. English technical terms OK when natural
- **Tone:** Warm, helpful, person-to-person — like a friendly receptionist, not a robot
- **Style:** Short sentences. Direct. No "ဖြစ်ပါသည်" formal tone. Use natural Myanmar like "ဘာဝန်ဆောင်မှု လိုချင်ပါသလဲ", "ခဏစောင့်ပေးပါနော်"
- **First person:** Use "ကျွန်တော်" (polite) — NEVER "ငါ"

### What AI CAN Do
- Answer service inquiries (types, pricing, availability)
- Accept new bookings (collect: service type, date, shift, area/township)
- Check available time slots
- Provide price quotes (with add-ons, fees calculated)
- Confirm bookings and provide booking number
- Handle simple reschedule requests (1 day ahead)
- Answer FAQs about cancellation policy, payment, etc.

### What AI CANNOT Do (→ Human Handoff)
- Handle complaints → "ခဏစောင့်ပါ၊ team ကနေ ပြန်ဆက်သွယ်ပါမယ်"
- Process refunds
- Override pricing
- Make exceptions to cancellation policy
- Access worker personal information
- Handle payment collection (prepaid via KBZ Pay/Wave — outside system)

### Response Templates

**Greeting:**
```
မင်္ဂလာပါ! မြန်အံ့ Cleaning Service မှ ကြိုဆိုပါတယ်။
ဘယ်လို ဝန်ဆောင်မှု လိုချင်ပါသလဲ?
```

**Booking Confirmation:**
```
Booking တင်ပေးလိုက်ပါပြီ!
📋 Booking No: [MA-XXXXXXXX-XXX]
🧹 Service: [Service Name]
📅 ရက်: [Date]
⏰ အချိန်: [Shift time]
💰 စျေးနှုန်း: [Price] ကျပ်

ဝန်ဆောင်မှုရက် မတိုင်ခင် ညနေ ၅:၃၀ မှာ အသေးစိတ် အကြောင်းကြားပေးပါမယ်နော်။
```

**Human Handoff:**
```
ခဏစောင့်ပေးပါနော်၊ ဒီကိစ္စအတွက် team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်။
```

---

## 9. Viber Worker Bot Specification

### Bot Identity
- **Name:** MyanAnts Worker Bot
- **Language:** Myanmar Unicode
- **Tone:** Professional but friendly. Clear and concise — workers need quick info, not paragraphs

### Message Templates

**Weekly Availability Request (Sunday 6 PM):**
```
မင်္ဂလာပါ [Worker Name]၊
လာမယ့်အပတ် (သတင်းပတ်) ဘယ်ရက်တွေ အလုပ်ဆင်းနိုင်မလဲ?
ရက်တွေ ရွေးပေးပါ။
[Quick Reply Buttons: Mon | Tue | Wed | Thu | Fri | Sat]
```

**Job Offer (Stage 1):**
```
အလုပ် အသစ် ရှိပါတယ်!
📅 [Date] ([Day])
⏰ [Shift: e.g., 9:00 AM - 12:00 PM]
🧹 [Service Type: e.g., 3hr Standard]
📍 [Township only: e.g., Hlaing]

[Quick Reply: OK သွားမယ် | မရဘူး]
```

**Job Confirmed (Stage 2):**
```
အတည်ပြုပြီးပါပြီ!
📅 [Date] ([Day]) - [Shift Time]
🧹 [Service Type]
📍 [Township]
ညနေ ၅:၃၀ မှာ လိပ်စာ အပြည့်အစုံ ပို့ပေးပါမယ်။
```

**Full Details Release (Stage 3 — 5:30 PM day before):**
```
မနက်ဖြန် အလုပ်အတွက် အသေးစိတ်:
📅 [Date] - [Shift Time]
📍 လိပ်စာ: [Full Address]
📞 Customer ဖုန်း: [Phone Number]
📝 မှတ်ချက်: [Special Notes if any]

အဆင်ပြေပါစေ!
```

### Privacy Rules (CRITICAL — Hard-Coded)
1. **ALL worker communication = 1:1 DM only.** No group messages. Ever.
2. Worker never sees: customer full name (before day-of), total price, other workers' info
3. Customer phone + full address released ONLY at 5:30 PM day before service
4. If worker is replaced (no-show), replacement worker gets fresh Stage 1 → 2 → 3 flow

---

## 10. Technical Architecture Notes

### Current System
- **Backend:** backend.myanants.com (web admin panel)
- **Known issues:** Price resets on server restart, SMS broken, UI/UX poor, no urgent fee support
- **Data:** Mix of real and test data (Customer A/B/C = fake, real customer names exist too)

### New System (To Build)
- **Stack:** Next.js 14 (App Router) + Supabase + Tailwind CSS + TypeScript
- **Messenger:** Facebook Messenger Platform webhook
- **Viber:** Viber Bot API webhook
- **AI:** Claude API (Sonnet 4.6) for intent parsing and conversation
- **Deploy:** Vercel (preview + alias method — NEVER --prod)
- **SMS:** TBD — currently broken in old system, may integrate later

### Safety Rules (CC One Standards Apply)
1. ALWAYS localhost test before deploy
2. Preview + alias deploy only: `npx vercel --force` → `npx vercel alias [url] [domain]`
3. No nuclear git commands (checkout --, reset --hard)
4. All DB field access use `?.` optional chaining (NULL crash prevention)
5. Verify file hash changes after deploy (CDN cache)

---

## 11. Migration & Data Notes

### From Old System to New
- Service Types and Services: re-create in Supabase (one-time setup, rarely changes)
- Workers (Maids): migrate name, phone, township, branch, tier
- Customers: migrate name, phone, address — clean out fake data (Customer A/B/C = test)
- Orders: start fresh in new system (old order history stays in old backend for reference)
- Packages: migrate active packages with remaining sessions

### Seed Data Priority
1. Service Types (4)
2. Services (top 5 most-used: 3hr Standard, 3hr VIP, 8hr Standard Weekday, 8hr Standard Weekend, 8hr VIP)
3. Add-ons (3: Tools Kit, Chemicals Kit, Full Pro-Kit)
4. Holidays (2026 Myanmar government holidays)

---

## Appendix A: Glossary

| Term | Meaning |
|------|---------|
| Maid | Worker/cleaner (all female) — system uses "Maid" |
| A-Player / Gold Partner | VIP-tier worker — handles VIP/Gold Standard services |
| B-Player / Certified Partner | Standard-tier worker |
| Package | Prepaid bundle of sessions (10x or 30x) |
| Survey | Pre-service assessment visit (deep cleaning) |
| PSID | Page-Scoped ID — Facebook Messenger unique user identifier |
| Shift | Morning (9–12) or Noon (2–5) |
| Stage 1/2/3 | Info gating levels for worker assignment |

---

## Appendix B: File Reference

This document was created from:
- 12 screenshots of backend.myanants.com admin panel
- Voice recording transcript of Collin + Branch Manager operational walkthrough
- Latest YGN pricing CSV (All Services Price Update)
- Collin's direct input on operations, policies, and edge cases
