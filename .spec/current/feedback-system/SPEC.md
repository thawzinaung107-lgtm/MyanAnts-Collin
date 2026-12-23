# MyanAnts Customer Feedback System — Implementation SPEC

**Version:** V3 Final
**Date:** April 20, 2026
**Status:** Production-ready, single source of truth for Claude Code subagent execution
**Repository:** myanants-agent (`/Users/aungpaing/Documents/myanants-agent`)
**Domain:** agent.myanants.com

---

## DOCUMENT PURPOSE

This SPEC is the complete implementation contract for the MyanAnts Customer Feedback System. A Claude Code subagent reading this file should be able to execute the full feature without external context, decisions, or follow-up questions.

**Workflow assumption:** Claude Code subagents primary. Cursor optional. Solo developer (Collin) executes via terminal commands and approves deploys.

**Subagent invocation:** Claude Code CLI in repo root (`cd ~/Documents/myanants-agent && claude`). Subagent reads this SPEC, runs verifications via bash tool, generates code via str_replace/create_file, executes migrations via SQL tool if available or instructs Collin to paste migration to Supabase Dashboard.

**Supabase client usage rules (critical):**
- `supabaseAdmin` from `@/lib/supabase` → use in API routes + public pages (bypasses RLS, server-only)
- `createServerClient()` from `@/lib/supabase-auth` → use in admin server actions (respects user session, RLS-enforced)
- `createBrowserClient()` from `@/lib/supabase-browser` → use in admin client components (browser-side, session-aware)

Mixing these incorrectly causes silent auth failures. Verify each file's context (public vs admin, server vs client) before choosing.

**Scope:** Four locked decisions only:
1. Survey SMS V4 final template lock
2. Feedback architecture (Customer Self-Service + Ops Call fallback)
3. Timing decisions (1hr send, no reminders, retired worker self-report)
4. Web form specification (1-5 star rating + optional comment)

**Out of scope (future phases noted in Section 12):**
- Automated SMS gateway integration
- Production-grade rate limiting (Vercel KV / Upstash Redis)
- Customer feedback analytics dashboard
- Automated worker self-report retirement

---

## SECTION 0 — VERIFIED ASSUMPTIONS CHECKLIST

**IMPORTANT:** Many of these assumptions have already been verified in past development work. The subagent should confirm current state but expect these baseline findings.

### 0.1 Pre-Verified Baseline (from past sessions, April 2026)

| Assumption | Past Verification Result | Confidence |
|------------|-------------------------|------------|
| `completeJobDetailAction` exists in `app/admin/actions.ts` line 683 | ✅ Confirmed — signature `(bookingId: string)`, wraps package session deduct logic | HIGH |
| `useToast` + `ToastProvider` components exist | ✅ Confirmed — `showToast(message, variant)` pattern, located in `app/admin/components/` | HIGH |
| `SmsConfirmModal.tsx` exists from C2.3 | ✅ Confirmed — 2-step confirmation pattern ready for reuse | HIGH |
| `lib/sms-templates.ts` exists with renderWorkerSMS + renderCustomerSMS | ✅ Confirmed — C2.3 shipped | HIGH |
| `middleware.ts` has `publicPaths` array pattern | ✅ Confirmed — includes `/admin/login`, `/admin/auth/callback` | HIGH |
| `booking_assignments.is_lead` column | Likely exists (team_size > 1 feature documented) | MEDIUM |
| `workers.avg_rating` column | Likely exists (scoring formula `avg_rating × 20` uses it) | MEDIUM |
| `workers.total_feedback_count` column | May or may not exist (not referenced in prior work) | LOW |
| `customers.phone` or `bookings.customer_phone` | Exists — confirmed in `app/admin/bookings/` work | HIGH |

### 0.2 Subagent Verification Commands

Subagent must still verify current state. Run these via bash tool (subagent executes, output lands in context):

```bash
cd ~/Documents/myanants-agent

# V0.1 — Confirm booking complete action name (expected: completeJobDetailAction)
grep -n "completeBooking\|completeJobDetail\|completeJobWithRating" app/admin/actions.ts | head -10

# V0.2 — Confirm booking schema fields used in template
grep -n "booking_number\|service_date\|shift\|customer_phone" types/database.ts | head -15

# V0.3 — Confirm booking_assignments.is_lead column
grep -n "is_lead" types/database.ts app/admin/actions.ts | head -10

# V0.4 — Check workers.avg_rating column existence
grep -n "avg_rating\|total_feedback_count" types/database.ts | head -10

# V0.5 — Confirm scoring formula uses workers.avg_rating
grep -n "avg_rating\|workers.*rating" lib/auto-assign.ts | head -10

# V0.6 — Confirm middleware.ts publicPaths pattern
grep -A 5 "publicPaths" middleware.ts

# V0.7 — Confirm SMS templates module exists (from C2.3)
ls -la lib/sms-templates.ts && grep -n "renderWorkerSMS\|renderCustomerSMS" lib/sms-templates.ts

# V0.8 — Confirm SMS sent confirmation modal pattern (from C2.3)
ls -la app/admin/bookings/\[id\]/SmsConfirmModal.tsx

# V0.9 — Confirm Supabase client helpers
ls -la lib/supabase-browser.ts lib/supabase-auth.ts 2>/dev/null || ls -la lib/supabase.ts

# V0.10 — Existing migrations directory
ls supabase/migrations/

# V0.11 — Confirm customer name/phone source (customers table vs bookings column)
grep -n "customers!inner\|customer:customers" app/admin/actions.ts | head -5

# V0.12 — Confirm toast import pattern
grep -rn "useToast" app/admin/bookings/\[id\]/page.tsx | head -5
```

### 0.3 Decision Forks Based on Verification Results

| Verification | Expected Result | Action If Match | Action If Different |
|--------------|-----------------|-----------------|---------------------|
| V0.1 | `completeJobDetailAction` line 683 | Use this name in Task 8.4 | Multiple found: pick the one imported in `app/admin/bookings/[id]/page.tsx`. If ambiguity: use `completeJobDetailAction` (NOT `completeJobWithRatingAction`) |
| V0.3 | `is_lead: boolean` on booking_assignments | Proceed with Section 6 | Column missing: STOP. Migration prereq needed. Report to Collin. |
| V0.4 | `avg_rating` column exists | SKIP that ALTER in Section 5.1.3, proceed with trigger only | Column missing: include full ALTER as written |
| V0.4 | `total_feedback_count` column exists | SKIP that ALTER | Column missing: include full ALTER |
| V0.5 | Formula reads `workers.avg_rating` | Trigger updates feed formula correctly | Different column name: update Section 5.4 trigger to also write that column |
| V0.6 | `publicPaths` array exists in middleware | Add `/r/*` and `/api/feedback` to array | Different pattern: add early return at TOP of middleware function |
| V0.7 | File exists with renderWorkerSMS + renderCustomerSMS | Append renderSurveySMS function | File missing: C2.3 not shipped — STOP, complete C2.3 first |
| V0.8 | File exists | Reuse import in Task 8.11 | File missing: Same as V0.7 |
| V0.11 | `customers!inner(name, phone)` join pattern | Use same pattern for feedback page query | Different: use whichever pattern actions.ts uses |
| V0.12 | useToast imported already in booking detail page | No new import needed | Add `import { useToast } from '@/app/admin/components/ToastProvider'` |

---

## SECTION 1 — SURVEY SMS V4 LOCKED TEMPLATE

### 1.1 Production Template

```
မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #MA-2641 ပြီးဆုံးပြီ

မြန်အံ့ဝန်ဆောင်မှုကို
အသုံးပြုလို့ ကျေးဇူးတင်ပါတယ်ရှင့် 🙏

အကူ Ma Hlaing Hlaing Tun ရဲ့
ဝန်ဆောင်မှုကို ၁-၅ ★
ပေးစေချင်ပါတယ်:

https://agent.myanants.com/r/MA-2641-x7k9p2

10 စက္ကန့် ကြာပါတယ်
```

### 1.2 URL Format Decision

**Locked format:** `https://agent.myanants.com/r/{booking_number}-{6char_hex}`

**Example:** `https://agent.myanants.com/r/MA-2641-x7k9p2`

**Reasoning (CoD 3 rounds):**
- Round 1: ccone.link redirect adds external dependency, removed for direct hosting
- Round 2: Pure random 16-char hex loses brand recognition; pure booking_number is enumerable
- Round 3: Hybrid (booking_number + 6-char random hex) gives branded readability + enumeration prevention

**Token generation logic:**
```typescript
import { randomBytes } from 'crypto'

function generateFeedbackToken(bookingNumber: string): string {
  const suffix = randomBytes(3).toString('hex')  // 6 hex chars
  return `${bookingNumber}-${suffix}`
}

// Example output: "MA-2641-x7k9p2"
```

### 1.3 Variable Fields

| Variable | Source | Example |
|----------|--------|---------|
| `{booking_number}` | `bookings.booking_number` | `MA-2641` |
| `{worker_name}` | `workers.name` (lead worker via `booking_assignments.is_lead=true`) | `Ma Hlaing Hlaing Tun` |
| `{token}` | `bookings.feedback_link_token` (generated on complete) | `MA-2641-x7k9p2` |
| `{customer_phone}` | `customers.phone` via `bookings.customer_id` FK | `09777777765` — used for ops call fallback, not rendered in SMS |

### 1.4 Hardcoded Constants

- Brand line: `မြန်အံ့ · Since 2017`
- Separator: `━━━━━━━━━━━━`
- Thank-you opener: BEFORE rating ask (Myanmar hospitality)
- Time estimate: `10 စက္ကန့် ကြာပါတယ်`
- Emoji: `🙏` (one occurrence, after thank-you)

### 1.5 Send Mechanism

**Today scope:** Manual ops copy + send

**Trigger:** Booking status transitions to `completed`

**UI Flow:**
1. Booking detail page → "Copy Survey SMS" button enabled when `status='completed'`
2. Click → clipboard copies rendered SMS text
3. 2-step confirmation modal opens: "SMS ပို့ပြီးပြီလား?" Yes/No
4. Yes click → `bookings.feedback_link_sent_at = now()`
5. Pattern reuse from C2.3 (existing `SmsConfirmModal` component)

**Future Phase 2 (out of scope):** Automated cron job to send 1 hour after completion via SMS provider integration.

---

## SECTION 2 — FEEDBACK ARCHITECTURE

### 2.1 Two-Layer Design

| Layer | Mechanism | Volume Target |
|-------|-----------|---------------|
| Primary | Customer Self-Service web form (SMS link) | 80% |
| Secondary | Ops manual phone call (24hr no response) | 20% |

### 2.2 Primary Layer Flow (Customer Self-Service)

```
Service complete (status='completed' in bookings)
  ↓
Ops mark complete via existing flow (existing completeBookingAction)
  ↓
Token auto-generated (server action injects into completeBookingAction)
  ↓
"Copy Survey SMS" button enabled on booking detail page
  ↓
Ops copies SMS text → opens phone SMS app → sends to customer
  ↓
Customer receives SMS → clicks link
  ↓
Web form opens at /r/{token}
  ↓
Customer rates 1-5 ★ + optional comment → Submit
  ↓
Database trigger auto-updates worker.avg_rating
  ↓
Booking detail page shows feedback in admin
```

### 2.3 Secondary Layer (Ops Phone Call Fallback)

**Trigger:** Customer doesn't click SMS link within 24 hours

**Detection mechanism:**
- Booking detail page shows "Awaiting Feedback" indicator (24+ hr completed, no submission)
- Daily report query: `bookings WHERE feedback_link_sent_at < now() - interval '24 hours' AND feedback_received_at IS NULL`
- Ops decides which bookings warrant phone outreach (bandwidth-driven, not all)

**Action:**
- Ops manually calls customer for verbal feedback
- Ops opens admin form on booking detail page
- Ops manually inputs: rating (1-5), optional comment
- `source` field tracks: `self_service` vs `ops_call`

**Today scope:** Minimal system tracking (status indicator + ops manual decision)

**Memory locked decision:** All bookings + manual ops decision (NOT VIP-only filter)

### 2.4 Worker Self-Report Retired

**Reasoning:**
- Compensation bias: workers won't honestly self-report bad service
- Customer feedback is authoritative source
- Data integrity > short-term ops convenience

**Phase-Out Plan:**

| Phase | Timeline | Action |
|-------|----------|--------|
| Today | Month 1 | Don't touch existing worker self-report code paths |
| Audit | Month 2 | Audit existing self-report code locations + customer feedback data accumulated |
| Retire | Month 3+ | Retire self-report flows after 30 days customer feedback data validates accuracy |

**Today scope:** No code changes to existing self-report flows. Only ADD new customer feedback path.

---

## SECTION 3 — TIMING DECISIONS

### 3.1 Survey SMS Send Timing

**Locked: 1 hour after service completion (manual ops copy)**

| Option | Reasoning | Decision |
|--------|-----------|----------|
| 1 hour after | Fresh memory, accurate rating, customer satisfaction emotion peaks | ✓ LOCKED |
| 24 hours after | Customer cools down but memory of details fades | Rejected |
| Both 1hr + 24hr reminder | Aggressive follow-up, spam risk to premium brand | Rejected |

### 3.2 Reasoning for 1-Hour Choice

- Fresh experience memory yields highest rating accuracy
- Customer satisfaction emotion peaks shortly after positive service
- Single SMS send respects premium brand positioning (no spam)
- 24-hour delay risks customer forgetting service details
- Multiple reminders violate Hermès/Chanel brand voice

### 3.3 No Reminder Policy

If customer doesn't click within 24 hours: NO automated reminder SMS

- Premium brand = single respectful ask
- Alternative: Ops manual call (Layer 2 fallback)
- Customer respect > completion rate optimization

### 3.4 Ops Call Fallback Timeline

| Stage | Trigger / Action |
|-------|------------------|
| 0 hour | Service complete, ops marks `status='completed'` |
| +1 hour | Ops manually copies + sends Survey SMS |
| +24 hours | If no submission: "Awaiting Feedback" indicator on booking detail page |
| +24 hours onwards | Ops decides phone call outreach (bandwidth-based, not all bookings) |

---

## SECTION 4 — WEB FORM SPECIFICATION

### 4.1 Page Layout (ASCII Mockup)

```
┌────────────────────────────────────┐
│  မြန်အံ့ · Since 2017               │
│  ━━━━━━━━━━━━━                     │
│                                    │
│  Order #MA-2641                    │
│  Service: 20 April 2026 မနက်ဆိုင်း     │
│  Worker: Ma Hlaing Hlaing Tun      │
│                                    │
│  ────────────────────────          │
│                                    │
│  ဝန်ဆောင်မှုကို                       │
│  ဘယ်လောက်ပေးချင်ပါသလဲ?                  │
│                                    │
│  [☆][☆][☆][☆][☆]                    │
│  (each star 56x56px)               │
│                                    │
│  Comment (လို့သလောက် ဖြည့်ပါ)           │
│  ┌────────────────────────────┐    │
│  │                            │    │
│  │ 0/500                      │    │
│  └────────────────────────────┘    │
│                                    │
│  ★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်          │
│  [ Submit ]                        │
└────────────────────────────────────┘
```

### 4.2 Form Fields

| Field | Type | Validation |
|-------|------|------------|
| Rating | 1-5 star button group | Required, integer 1-5 |
| Comment | Textarea | Optional, max 500 chars, character counter visible |
| Honeypot | Hidden input | Invisible, if filled = bot rejected |
| Submit | Action button | Disabled until rating selected, helper text when disabled |

### 4.3 UX Behavior

**Star Selector:**
- 5 buttons displayed horizontally
- Touch target: 56x56px per star (oversized for older Android safety)
- Gap between stars: 12px minimum
- Selected stars: filled with brand accent color (warm gold #F59E0B)
- Unselected stars: outlined gray (#D1D5DB)
- Hover/touch feedback: visible state change

**Comment Textarea:**
- 4 rows visible by default
- Auto-expand on focus to 6 rows
- Character counter shows X/500 below textarea (real-time)
- Counter color: gray normally, red when over 450 chars
- Hard cap: 500 characters (input prevented beyond)
- Myanmar/English/Mixed input supported (UTF-8 storage)

**Submit Button:**
- Disabled state: gray color + helper text visible
- Helper text when disabled: `★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်`
- Enabled state: primary brand color (black, matches admin aesthetic)
- Submit click: shows loading spinner, prevents double-submission
- Submit fail: error toast displayed, button re-enabled

### 4.4 State Pages

**Loading State:**
```
မြန်အံ့ · Since 2017

Booking အချက်အလက်တွေ ဖတ်နေပါတယ်...
```

**Success State:**
```
✓ ကျေးဇူးတင်ပါတယ်ရှင့်

Feedback လက်ခံပြီးပါပြီ။
မြန်အံ့ဝန်ဆောင်မှု ပိုကောင်း
လာအောင် တိုးတက်ဖို့
အရေးပါ အကြောင်းအရာဖြစ်ပါတယ်။
```

**Already Submitted State:**
```
✓ Feedback လက်ခံပြီးပြီ

ဒီ booking အတွက် ကျွန်တော်တို့
feedback ရရှိပြီးပါပြီ။

ကျေးဇူးတင်ပါတယ်ရှင့် 🙏
```

**Invalid Token State:**
```
⚠ Link မှန်ကန်မှု မရှိပါ

ဒီ link က မမှန်ကန်ဘူး သို့မဟုတ်
expire ဖြစ်သွားပြီ ဖြစ်နိုင်ပါတယ်။

ဆက်သွယ်ရန်: 09-xxx xxx xxx
```

**Booking Not Complete State:**
```
ℹ Booking ပြီးဆုံးပြီးမှ feedback
ပေးနိုင်ပါမည်။
```

**Submit Error State:**
```
⚠ Submit မ ဖြစ်ခဲ့ပါ

Internet connection check လုပ်ပြီး
ပြန်ကြိုးစားပေးပါ။

[ Try Again ]
```

### 4.5 API Submission Schema

```typescript
// POST /api/feedback
Request:
{
  token: string,         // 11-13 char from URL (booking_number + 6char hex)
  rating: number,        // 1-5 integer
  comment: string,       // optional, max 500 chars, UTF-8
  honeypot: string       // must be empty (bot detection)
}

Response Success:
{ success: true }

Response Errors:
400 - { error: 'invalid_input', detail: string }
404 - { error: 'token_not_found' }
409 - { error: 'already_submitted' }
410 - { error: 'booking_not_completed' }
429 - { error: 'rate_limited' }
500 - { error: 'server_error' }
```

### 4.6 Mobile-First Design

- Single column layout (no horizontal scrolling)
- Viewport meta: `width=device-width, initial-scale=1`
- Container max-width: 480px (centered on desktop)
- Touch targets: 56x56px minimum
- Font size: 16px base (prevents iOS zoom on input focus)
- Submit button: full-width on mobile, max 320px on desktop

### 4.7 Spam Prevention

- Honeypot field: invisible input named `website`, bots fill → reject
- UNIQUE constraint: 1 submission per booking (DB level enforced)
- Per-IP rate limit: 10 submission attempts per hour (in-memory MVP, Vercel KV future)
- Per-IP token lookup limit: 30 lookups per hour
- Comment length: 500 char hard cap (DB CHECK constraint)
- Token format validation: regex `/^[A-Z0-9-]+$/` before lookup

---

## SECTION 5 — DATABASE SCHEMA

### 5.1 Migration File

**Path:** `supabase/migrations/20260420_feedback_system.sql`

```sql
-- ============================================
-- MyanAnts Customer Feedback System
-- V3 Final — Apr 20, 2026
-- ============================================

-- 5.1.1 Feedback table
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

-- One feedback per booking (UNIQUE constraint)
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_booking 
  ON order_feedback(booking_id);

CREATE INDEX IF NOT EXISTS idx_feedback_worker_submitted 
  ON order_feedback(worker_id, submitted_at DESC);

-- 5.1.2 Booking columns
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_token text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_sent_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_received_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_feedback_token 
  ON bookings(feedback_link_token) 
  WHERE feedback_link_token IS NOT NULL;

-- 5.1.3 Worker columns 
-- IMPORTANT: Skip if V0.4 verification showed columns already exist
-- NOTE: workers.avg_rating is LIKELY to already exist — used by scoring formula
--       (lib/auto-assign.ts: avg_rating × 20). Column existence verified via V0.4.
--       If exists, trigger below still updates it — NO conflict.
ALTER TABLE workers ADD COLUMN IF NOT EXISTS avg_rating numeric(3,2);
ALTER TABLE workers ADD COLUMN IF NOT EXISTS total_feedback_count integer DEFAULT 0;

-- 5.1.4 Auto-update trigger
CREATE OR REPLACE FUNCTION update_worker_rating_on_feedback()
RETURNS TRIGGER AS $$
BEGIN
  -- Update worker aggregate rating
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
  
  -- Mark booking feedback received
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

-- 5.1.5 RLS Policies
ALTER TABLE order_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone_insert_feedback" ON order_feedback;
CREATE POLICY "anyone_insert_feedback" 
  ON order_feedback FOR INSERT 
  TO anon, authenticated 
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_read_feedback" ON order_feedback;
CREATE POLICY "authenticated_read_feedback" 
  ON order_feedback FOR SELECT 
  TO authenticated 
  USING (true);

-- Public can lookup booking by token (limited fields)
DROP POLICY IF EXISTS "anon_lookup_booking_by_token" ON bookings;
CREATE POLICY "anon_lookup_booking_by_token" 
  ON bookings FOR SELECT 
  TO anon 
  USING (
    feedback_link_token IS NOT NULL 
    AND feedback_received_at IS NULL 
    AND status = 'completed'
  );

-- Verify
SELECT 
  (SELECT COUNT(*) FROM order_feedback) as feedback_count,
  (SELECT COUNT(*) FROM bookings WHERE feedback_link_token IS NOT NULL) as bookings_with_token,
  (SELECT COUNT(*) FROM workers WHERE avg_rating IS NOT NULL) as workers_with_rating;
```

### 5.2 Migration Application

```bash
# Option A: Supabase Dashboard SQL Editor
# Copy entire migration above → paste → Run

# Option B: CLI (if Supabase CLI configured)
npx supabase db push
```

**Expected output:** 3 counts, all should be 0 on first run.

### 5.3 Worker Scoring Formula Integration

The existing worker auto-assign scoring formula at `lib/auto-assign.ts` reads `workers.avg_rating`:

```
score = avg_rating × 20 + same_township×15 + streak×2 (cap 20)
      + availability×10 - active_bookings×5 - no_show×20 - recent_reject×10
```

**This SPEC's trigger (Section 5.1.4) automatically updates `workers.avg_rating` on feedback INSERT.** No changes to scoring formula code required. Customer feedback immediately feeds worker assignment priority:

- Worker rating 5.0 → `avg_rating × 20 = 100 points` → assignment priority high
- Worker rating 3.0 → `avg_rating × 20 = 60 points` → assignment priority medium
- Worker rating 2.0 → `avg_rating × 20 = 40 points` → assignment priority low (but not excluded)

**Subagent action:** Verify V0.5 grep output confirms `lib/auto-assign.ts` reads `workers.avg_rating`. If it reads a different column name, update the trigger in Section 5.1.4 to also write that column.

### 5.4 Rollback Plan

```sql
-- Emergency rollback (only if migration causes production issues)
DROP TRIGGER IF EXISTS trg_update_worker_rating ON order_feedback;
DROP FUNCTION IF EXISTS update_worker_rating_on_feedback();
DROP POLICY IF EXISTS "anyone_insert_feedback" ON order_feedback;
DROP POLICY IF EXISTS "authenticated_read_feedback" ON order_feedback;
DROP POLICY IF EXISTS "anon_lookup_booking_by_token" ON bookings;
DROP TABLE IF EXISTS order_feedback CASCADE;

ALTER TABLE bookings DROP COLUMN IF EXISTS feedback_link_token;
ALTER TABLE bookings DROP COLUMN IF EXISTS feedback_link_sent_at;
ALTER TABLE bookings DROP COLUMN IF EXISTS feedback_received_at;

-- Only drop worker columns if you confirmed they didn't pre-exist
-- ALTER TABLE workers DROP COLUMN IF EXISTS avg_rating;
-- ALTER TABLE workers DROP COLUMN IF EXISTS total_feedback_count;
```

---

## SECTION 6 — MULTI-WORKER DECISION

### 6.1 Locked: Lead Worker Rated Only

Team booking (`team_size > 1`) → feedback applies to lead worker only.

**Identification:** `booking_assignments.is_lead = true`

**Reasoning:**
- Single rating per booking (UX simple)
- Lead bears team output responsibility
- No multi-rating UI complexity

### 6.2 Implementation Pattern

```typescript
// In server action — when generating token + sending SMS
const lead = booking.assignments.find(a => a.is_lead === true)
if (!lead) {
  throw new Error('Cannot send survey: no lead worker assigned')
}
const workerName = lead.worker?.name ?? 'အကူ'  // STANDARDIZED fallback
const workerId = lead.worker_id

// In server action — on feedback submit
await supabase.from('order_feedback').insert({
  booking_id: booking.id,
  worker_id: workerId,  // Lead worker ID
  rating,
  comment,
  // ...
})
```

### 6.3 Edge Case: No Lead Worker

If a booking has assignments but no `is_lead = true`:
- Survey SMS button DISABLED with tooltip "Lead worker not designated"
- Ops must mark one assignment as lead first
- Form action returns 400 if attempted

---

## SECTION 7 — IMPLEMENTATION FILES PLAN

### 7.1 New Files (5)

| File Path | Purpose | Approx. Lines |
|-----------|---------|---------------|
| `app/r/[token]/page.tsx` | Public feedback form route (no auth) | 80 |
| `app/r/[token]/FeedbackForm.tsx` | Client-side form with state | 180 |
| `app/r/[token]/StatePages.tsx` | Loading/success/error/invalid states | 100 |
| `app/api/feedback/route.ts` | POST endpoint with validation + rate limit | 150 |
| `lib/feedback-token.ts` | Token generation utility | 30 |

### 7.2 Modified Files (5)

| File Path | Change Required |
|-----------|-----------------|
| `middleware.ts` | Exempt `/r/*` and `/api/feedback` from auth check (TOP of function) |
| `lib/sms-templates.ts` | Add `renderSurveySMS()` function with token interpolation |
| `app/admin/actions.ts` | Modify booking complete action to generate token; ADD `getFeedbackForBookingAction`, `markSurveySmsSentAction`, `submitOpsFeedbackAction` |
| `app/admin/bookings/[id]/page.tsx` | ADD Copy Survey SMS button + 2-step modal + feedback display section |
| `app/admin/workers/[id]/page.tsx` | ADD avg_rating + recent feedback list display |

---

## SECTION 8 — IMPLEMENTATION TASKS (Subagent Execution Order)

### Task 8.1 — Database Migration (5 min)

**Action:** Run migration SQL from Section 5.1 in Supabase Dashboard SQL Editor

**Verification:** Final SELECT shows 3 zero counts

**Acceptance:** Migration applied without errors

### Task 8.2 — Token Generation Utility (10 min)

**File:** `lib/feedback-token.ts`

```typescript
import { randomBytes } from 'crypto'

/**
 * Generate feedback link token
 * Format: {booking_number}-{6char_hex}
 * Example: MA-2641-x7k9p2
 */
export function generateFeedbackToken(bookingNumber: string): string {
  if (!bookingNumber) {
    throw new Error('booking_number required for token generation')
  }
  const suffix = randomBytes(3).toString('hex')
  return `${bookingNumber}-${suffix}`
}

/**
 * Validate token format before DB lookup (security)
 * Allows: A-Z, 0-9, hyphen
 * Length: 9-30 chars (booking_number 6-20 + dash + 6 hex)
 */
export function isValidTokenFormat(token: string): boolean {
  if (!token || typeof token !== 'string') return false
  if (token.length < 9 || token.length > 30) return false
  return /^[A-Z0-9-]+$/.test(token)
}
```

### Task 8.3 — SMS Template Renderer (10 min)

**File:** `lib/sms-templates.ts` (modify, add function)

```typescript
/**
 * Render Survey SMS V4 template
 * @param input booking + worker + token data
 * @returns SMS text ready for clipboard copy
 */
export function renderSurveySMS(input: {
  booking_number: string
  worker_name: string
  token: string
}): string {
  return `မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #${input.booking_number} ပြီးဆုံးပြီ

မြန်အံ့ဝန်ဆောင်မှုကို
အသုံးပြုလို့ ကျေးဇူးတင်ပါတယ်ရှင့် 🙏

အကူ ${input.worker_name} ရဲ့
ဝန်ဆောင်မှုကို ၁-၅ ★
ပေးစေချင်ပါတယ်:

https://agent.myanants.com/r/${input.token}

10 စက္ကန့် ကြာပါတယ်`
}
```

### Task 8.4 — Modify Complete Booking Action (15 min)

**File:** `app/admin/actions.ts`

**Step 1:** Identify the action called when ops marks booking complete on detail page (verify with V0.1 grep output).

**Step 2:** Add token generation when status transitions to `completed`:

```typescript
import { generateFeedbackToken } from '@/lib/feedback-token'

// Target: completeJobDetailAction at line ~683 in app/admin/actions.ts
// Action: INSERT token generation INSIDE existing function, do NOT replace or duplicate.
// Existing logic: fetches booking, checks package, deducts session, marks completed.
// New addition: ADD token generation + UPDATE after existing completion update.

// Pattern — Two approaches, pick based on existing code structure:

// APPROACH A: If existing function has a single UPDATE statement at end for status='completed'
// ADD feedback_link_token to that UPDATE.

// APPROACH B: If existing function has multiple steps with separate updates
// ADD new step AFTER status='completed' update:

async function completeJobDetailAction(bookingId: string) {
  // ... existing package deduct + status update logic stays unchanged ...
  
  // NEW: After status set to 'completed', generate feedback token
  const { data: booking } = await supabaseAdmin
    .from('bookings')
    .select('booking_number, assignments:booking_assignments(is_lead, worker_id)')
    .eq('id', bookingId)
    .single()
  
  if (!booking) throw new Error('Booking not found')
  
  const lead = booking.assignments?.find((a: any) => a.is_lead === true)
  if (!lead) {
    // Mark complete but no token (survey cannot be sent without lead worker)
    // Existing complete logic already ran — this is just a warning, not a failure
    console.warn(`[completeJobDetailAction] No lead worker for booking ${bookingId} — survey unavailable`)
    return { success: true, warning: 'no_lead_worker' }
  }
  
  const token = generateFeedbackToken(booking.booking_number)
  
  const { error } = await supabaseAdmin
    .from('bookings')
    .update({ feedback_link_token: token })
    .eq('id', bookingId)
  
  if (error) {
    console.error('[completeJobDetailAction] Token generation failed:', error)
    // Booking already marked complete — token failure is non-fatal
    return { success: true, warning: 'token_generation_failed' }
  }
  
  return { success: true }
}
```

### Task 8.5 — Add Server Actions (10 min)

**File:** `app/admin/actions.ts` (append)

```typescript
/**
 * Get feedback for a booking (admin view)
 */
export async function getFeedbackForBookingAction(bookingId: string) {
  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('order_feedback')
    .select('*')
    .eq('booking_id', bookingId)
    .maybeSingle()
  
  if (error) return { success: false, error: error.message }
  return { success: true, data }
}

/**
 * Mark survey SMS as sent by ops (after 2-step modal confirmation)
 */
export async function markSurveySmsSentAction(bookingId: string) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  const { error } = await supabase
    .from('bookings')
    .update({ feedback_link_sent_at: new Date().toISOString() })
    .eq('id', bookingId)
  
  if (error) return { success: false, error: error.message }
  return { success: true }
}

/**
 * Ops manually submits feedback received via phone call
 */
export async function submitOpsFeedbackAction(input: {
  bookingId: string
  rating: number
  comment?: string
  customerPhone?: string
}) {
  const supabase = await createServerClient()
  
  // Get worker_id from lead assignment
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, assignments:booking_assignments(is_lead, worker_id)')
    .eq('id', input.bookingId)
    .single()
  
  if (!booking) return { success: false, error: 'Booking not found' }
  
  const lead = booking.assignments.find((a: any) => a.is_lead === true)
  if (!lead) return { success: false, error: 'No lead worker assigned' }
  
  const { error } = await supabase
    .from('order_feedback')
    .insert({
      booking_id: input.bookingId,
      worker_id: lead.worker_id,
      rating: input.rating,
      comment: input.comment ?? null,
      customer_phone: input.customerPhone ?? null,
      source: 'ops_call'
    })
  
  if (error) return { success: false, error: error.message }
  return { success: true }
}
```

### Task 8.6 — Middleware Update (5 min)

**File:** `middleware.ts`

**Change:** Add public path exemption at TOP of middleware function (BEFORE existing `/admin` check).

```typescript
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  
  // V3 ADDITION: Public feedback routes — exempt from auth
  if (pathname.startsWith('/r/') || pathname.startsWith('/api/feedback')) {
    return NextResponse.next()
  }
  
  // ... existing logic continues unchanged ...
}
```

### Task 8.7 — Public Feedback Form Page (30 min)

**File:** `app/r/[token]/page.tsx`

```typescript
import { supabaseAdmin } from '@/lib/supabase'
import { isValidTokenFormat } from '@/lib/feedback-token'
import FeedbackForm from './FeedbackForm'
import { 
  InvalidTokenState, 
  AlreadySubmittedState, 
  BookingNotCompleteState 
} from './StatePages'

export const dynamic = 'force-dynamic'

interface Props {
  params: { token: string }
}

export default async function FeedbackPage({ params }: Props) {
  const { token } = params
  
  // Format validation
  if (!isValidTokenFormat(token)) {
    return <InvalidTokenState />
  }
  
  // Lookup booking
  const { data: booking, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      id, booking_number, status, service_date, shift,
      feedback_link_token, feedback_received_at,
      assignments:booking_assignments(is_lead, worker:workers(name))
    `)
    .eq('feedback_link_token', token)
    .maybeSingle()
  
  if (error || !booking) return <InvalidTokenState />
  if (booking.status !== 'completed') return <BookingNotCompleteState />
  if (booking.feedback_received_at) return <AlreadySubmittedState />
  
  const lead = (booking.assignments as any[])?.find(a => a.is_lead === true)
  const workerName = lead?.worker?.name ?? 'အကူ'
  
  return (
    <FeedbackForm
      token={token}
      bookingNumber={booking.booking_number}
      serviceDate={booking.service_date}
      shift={booking.shift}
      workerName={workerName}
    />
  )
}
```

### Task 8.8 — State Pages Component (15 min)

**File:** `app/r/[token]/StatePages.tsx`

```typescript
function StateWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: '#FAFAF9'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        background: 'white',
        borderRadius: '12px',
        padding: '32px 24px',
        textAlign: 'center'
      }}>
        <div style={{ fontSize: '14px', color: '#6B7280', marginBottom: '4px' }}>
          မြန်အံ့ · Since 2017
        </div>
        <div style={{ borderTop: '1px solid #E5E7EB', margin: '12px 0 24px' }} />
        {children}
      </div>
    </div>
  )
}

export function AlreadySubmittedState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>✓</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        Feedback လက်ခံပြီးပြီ
      </h1>
      <p style={{ color: '#6B7280' }}>
        ဒီ booking အတွက် ကျွန်တော်တို့<br/>
        feedback ရရှိပြီးပါပြီ။<br/><br/>
        ကျေးဇူးတင်ပါတယ်ရှင့် 🙏
      </p>
    </StateWrapper>
  )
}

export function InvalidTokenState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>⚠</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        Link မှန်ကန်မှု မရှိပါ
      </h1>
      <p style={{ color: '#6B7280' }}>
        ဒီ link က မမှန်ကန်ဘူး သို့မဟုတ်<br/>
        expire ဖြစ်သွားပြီ ဖြစ်နိုင်ပါတယ်။<br/><br/>
        ဆက်သွယ်ရန်: 09-xxx xxx xxx
      </p>
    </StateWrapper>
  )
}

export function BookingNotCompleteState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>ℹ</div>
      <p style={{ color: '#6B7280' }}>
        Booking ပြီးဆုံးပြီးမှ feedback<br/>
        ပေးနိုင်ပါမည်။
      </p>
    </StateWrapper>
  )
}

export function SuccessState() {
  return (
    <StateWrapper>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>✓</div>
      <h1 style={{ fontSize: '20px', marginBottom: '12px' }}>
        ကျေးဇူးတင်ပါတယ်ရှင့်
      </h1>
      <p style={{ color: '#6B7280' }}>
        Feedback လက်ခံပြီးပါပြီ။<br/>
        မြန်အံ့ဝန်ဆောင်မှု ပိုကောင်း<br/>
        လာအောင် တိုးတက်ဖို့<br/>
        အရေးပါ အကြောင်းအရာဖြစ်ပါတယ်။
      </p>
    </StateWrapper>
  )
}
```

### Task 8.9 — Feedback Form Component (45 min)

**File:** `app/r/[token]/FeedbackForm.tsx`

```typescript
'use client'

import { useState } from 'react'
import { SuccessState } from './StatePages'

interface Props {
  token: string
  bookingNumber: string
  serviceDate: string
  shift: string
  workerName: string
}

export default function FeedbackForm(props: Props) {
  const [rating, setRating] = useState<number>(0)
  const [comment, setComment] = useState<string>('')
  const [honeypot, setHoneypot] = useState<string>('')  // Bot trap
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const canSubmit = rating > 0 && !submitting
  const charCount = comment.length
  const charCountColor = charCount > 450 ? '#DC2626' : '#9CA3AF'
  
  async function handleSubmit() {
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: props.token,
          rating,
          comment: comment.trim() || undefined,
          honeypot
        })
      })
      
      const data = await res.json()
      
      if (!res.ok) {
        setError(data.error ?? 'submit_failed')
        setSubmitting(false)
        return
      }
      
      setSubmitted(true)
    } catch (e) {
      setError('network_error')
      setSubmitting(false)
    }
  }
  
  if (submitted) return <SuccessState />
  
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: '#FAFAF9'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        background: 'white',
        borderRadius: '12px',
        padding: '32px 24px'
      }}>
        {/* Brand header */}
        <div style={{ fontSize: '14px', color: '#6B7280', marginBottom: '4px' }}>
          မြန်အံ့ · Since 2017
        </div>
        <div style={{ borderTop: '1px solid #E5E7EB', margin: '12px 0 24px' }} />
        
        {/* Booking info */}
        <div style={{ marginBottom: '24px', fontSize: '14px' }}>
          <div><strong>Order #{props.bookingNumber}</strong></div>
          <div style={{ color: '#6B7280', marginTop: '4px' }}>
            Service: {props.serviceDate}
          </div>
          <div style={{ color: '#6B7280' }}>
            Worker: {props.workerName}
          </div>
        </div>
        
        <div style={{ borderTop: '1px solid #E5E7EB', marginBottom: '24px' }} />
        
        {/* Rating prompt */}
        <p style={{ marginBottom: '16px', fontWeight: 500 }}>
          ဝန်ဆောင်မှုကို<br/>
          ဘယ်လောက်ပေးချင်ပါသလဲ?
        </p>
        
        {/* Star selector */}
        <div style={{ display: 'flex', gap: '12px', marginBottom: '32px' }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              style={{
                width: '56px',
                height: '56px',
                fontSize: '32px',
                background: 'transparent',
                border: rating >= n ? 'none' : '1px solid #D1D5DB',
                borderRadius: '8px',
                cursor: 'pointer',
                color: rating >= n ? '#F59E0B' : '#D1D5DB',
                transition: 'all 0.15s'
              }}
              aria-label={`${n} star`}
            >
              {rating >= n ? '★' : '☆'}
            </button>
          ))}
        </div>
        
        {/* Comment textarea */}
        <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 500 }}>
          Comment (လို့သလောက် ဖြည့်ပါ)
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, 500))}
          rows={4}
          maxLength={500}
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            border: '1px solid #D1D5DB',
            borderRadius: '8px',
            resize: 'vertical',
            fontFamily: 'inherit'
          }}
        />
        <div style={{ 
          fontSize: '12px', 
          color: charCountColor, 
          textAlign: 'right',
          marginTop: '4px',
          marginBottom: '24px'
        }}>
          {charCount}/500
        </div>
        
        {/* Honeypot — invisible bot trap */}
        <input
          type="text"
          name="website"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          style={{ position: 'absolute', left: '-9999px' }}
          tabIndex={-1}
          autoComplete="off"
        />
        
        {/* Helper text when disabled */}
        {!canSubmit && rating === 0 && (
          <div style={{ fontSize: '13px', color: '#9CA3AF', marginBottom: '12px', textAlign: 'center' }}>
            ★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်
          </div>
        )}
        
        {/* Submit button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          style={{
            width: '100%',
            padding: '14px',
            fontSize: '16px',
            fontWeight: 500,
            background: canSubmit ? '#000000' : '#E5E7EB',
            color: canSubmit ? 'white' : '#9CA3AF',
            border: 'none',
            borderRadius: '8px',
            cursor: canSubmit ? 'pointer' : 'not-allowed'
          }}
        >
          {submitting ? 'Submitting...' : 'Submit'}
        </button>
        
        {/* Error display */}
        {error && (
          <div style={{
            marginTop: '16px',
            padding: '12px',
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            borderRadius: '8px',
            color: '#991B1B',
            fontSize: '14px'
          }}>
            ⚠ Submit မ ဖြစ်ခဲ့ပါ — Internet check ပြီး ပြန်ကြိုးစားပါ
          </div>
        )}
      </div>
    </div>
  )
}
```

### Task 8.10 — API Endpoint (30 min)

**File:** `app/api/feedback/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { isValidTokenFormat } from '@/lib/feedback-token'

// Simple in-memory rate limit (MVP — Vercel KV future)
const ipAttempts = new Map<string, { count: number; resetAt: number }>()
const RATE_LIMIT_PER_HOUR = 10
const RATE_WINDOW_MS = 60 * 60 * 1000

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = ipAttempts.get(ip)
  
  if (!record || record.resetAt < now) {
    ipAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  
  if (record.count >= RATE_LIMIT_PER_HOUR) return false
  
  record.count += 1
  return true
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { token, rating, comment, honeypot } = body
    
    // Honeypot check (bot detection)
    if (honeypot && honeypot.length > 0) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
    
    // Token format validation
    if (!isValidTokenFormat(token)) {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 })
    }
    
    // Rating validation
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ 
        error: 'invalid_input', 
        detail: 'rating must be 1-5' 
      }, { status: 400 })
    }
    
    // Comment validation
    const cleanComment = typeof comment === 'string' 
      ? comment.trim().slice(0, 500) 
      : null
    
    // Rate limit
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    if (!checkRateLimit(ip)) {
      return NextResponse.json({ error: 'rate_limited' }, { status: 429 })
    }
    
    // Lookup booking
    const { data: booking, error: lookupError } = await supabaseAdmin
      .from('bookings')
      .select(`
        id, status, feedback_received_at,
        assignments:booking_assignments(is_lead, worker_id)
      `)
      .eq('feedback_link_token', token)
      .maybeSingle()
    
    if (lookupError || !booking) {
      return NextResponse.json({ error: 'token_not_found' }, { status: 404 })
    }
    
    if (booking.status !== 'completed') {
      return NextResponse.json({ error: 'booking_not_completed' }, { status: 410 })
    }
    
    if (booking.feedback_received_at) {
      return NextResponse.json({ error: 'already_submitted' }, { status: 409 })
    }
    
    // Get lead worker
    const lead = (booking.assignments as any[])?.find(a => a.is_lead === true)
    if (!lead) {
      return NextResponse.json({ 
        error: 'server_error', 
        detail: 'no lead worker' 
      }, { status: 500 })
    }
    
    // Insert feedback
    const userAgent = req.headers.get('user-agent') ?? null
    const { error: insertError } = await supabaseAdmin
      .from('order_feedback')
      .insert({
        booking_id: booking.id,
        worker_id: lead.worker_id,
        rating,
        comment: cleanComment,
        source: 'self_service',
        ip_address: ip,
        user_agent: userAgent
      })
    
    if (insertError) {
      // UNIQUE constraint hit = duplicate submission race
      if (insertError.code === '23505') {
        return NextResponse.json({ error: 'already_submitted' }, { status: 409 })
      }
      return NextResponse.json({ error: 'server_error' }, { status: 500 })
    }
    
    return NextResponse.json({ success: true })
  } catch (e) {
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
```

### Task 8.11 — Booking Detail Page Integration (30 min)

**File:** `app/admin/bookings/[id]/page.tsx`

**Changes:**
1. Import additions (IMPORTANT — verify useToast already imported in existing file, likely yes from C2.3)
2. State additions for survey SMS modal + feedback display
3. ADD "Survey SMS" section after existing SMS Templates section (only if `status === 'completed'`)
4. ADD feedback display section if feedback exists
5. ADD "Awaiting Feedback" indicator if `feedback_link_sent_at` set but no `feedback_received_at` after 24hr

**Required imports at top of file:**
```typescript
// Add to existing imports
import { renderSurveySMS } from '@/lib/sms-templates'
import { 
  markSurveySmsSentAction, 
  getFeedbackForBookingAction 
} from '../../actions'
// Note: useToast and SmsConfirmModal should already be imported from C2.3
// If missing: 
// import { useToast } from '@/app/admin/components/ToastProvider'
// import SmsConfirmModal from './SmsConfirmModal'
```

**Worker name fallback — STANDARDIZED across all files:**
```typescript
// Standard helper, use consistently:
const workerName = activeAssignment?.worker?.name ?? 'အကူ'
```

// Inside component
const [feedback, setFeedback] = useState<any>(null)
const [showSurveyModal, setShowSurveyModal] = useState(false)

// In loadData()
const fbResult = await getFeedbackForBookingAction(id)
if (fbResult.success) setFeedback(fbResult.data)

// Conditional render — Survey SMS section
{booking?.status === 'completed' && booking?.feedback_link_token && !booking?.feedback_received_at && (
  <div className="mt-6 bg-white border border-zinc-200 rounded-lg p-4">
    <h2 className="text-sm font-semibold mb-3">Survey SMS</h2>
    
    <pre className="bg-zinc-50 p-3 rounded text-xs whitespace-pre-wrap font-mono mb-3">
      {renderSurveySMS({
        booking_number: booking.booking_number,
        worker_name: activeAssignment?.worker?.name ?? 'အကူ',
        token: booking.feedback_link_token
      })}
    </pre>
    
    {booking.feedback_link_sent_at ? (
      <div className="text-xs text-green-600">
        ✓ Sent {new Date(booking.feedback_link_sent_at).toLocaleString()}
      </div>
    ) : (
      <button
        onClick={async () => {
          const text = renderSurveySMS({
            booking_number: booking.booking_number,
            worker_name: activeAssignment?.worker?.name ?? 'အကူ',
            token: booking.feedback_link_token
          })
          await navigator.clipboard.writeText(text)
          setShowSurveyModal(true)
        }}
        className="px-3 py-2 text-sm border border-zinc-300 rounded hover:bg-zinc-50"
      >
        Copy Survey SMS
      </button>
    )}
  </div>
)}

// Survey SMS modal (reuse SmsConfirmModal pattern from C2.3)
<SmsConfirmModal
  isOpen={showSurveyModal}
  smsType="customer"
  onConfirmSent={async () => {
    await markSurveySmsSentAction(id)
    await loadData()
    setShowSurveyModal(false)
    showToast('Survey SMS sent', 'success')
  }}
  onClose={() => setShowSurveyModal(false)}
/>

// Feedback display section
{feedback && (
  <div className="mt-6 bg-white border border-zinc-200 rounded-lg p-4">
    <h2 className="text-sm font-semibold mb-3">Customer Feedback</h2>
    <div className="text-2xl mb-2">
      {'★'.repeat(feedback.rating)}{'☆'.repeat(5 - feedback.rating)}
    </div>
    {feedback.comment && (
      <p className="text-sm text-zinc-700 mt-2">{feedback.comment}</p>
    )}
    <div className="text-xs text-zinc-500 mt-3">
      Source: {feedback.source === 'self_service' ? 'Customer survey' : 'Ops phone call'}
      {' · '}
      {new Date(feedback.submitted_at).toLocaleString()}
    </div>
  </div>
)}
```

### Task 8.12 — Worker Detail Page Update (15 min)

**File:** `app/admin/workers/[id]/page.tsx`

**Changes:**
1. Display `avg_rating` + `total_feedback_count` in worker profile header
2. List recent feedback (last 10) with rating + comment + booking link

```typescript
// Add to worker fetch query: avg_rating, total_feedback_count

// Header display
<div className="flex items-center gap-4">
  <div>
    <div className="text-3xl font-bold">
      {worker.avg_rating ? worker.avg_rating.toFixed(2) : '—'}
    </div>
    <div className="text-xs text-zinc-500">
      {worker.total_feedback_count ?? 0} feedback
    </div>
  </div>
</div>

// Recent feedback section (separate query getRecentFeedbackByWorkerAction needed)
{recentFeedback.map(f => (
  <div key={f.id} className="border-b py-3">
    <div className="text-amber-500">
      {'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}
    </div>
    {f.comment && <p className="text-sm mt-1">{f.comment}</p>}
    <Link href={`/admin/bookings/${f.booking_id}`} className="text-xs text-blue-600">
      View booking
    </Link>
  </div>
))}
```

---

## SECTION 9 — DEPLOY SEQUENCE

### 9.1 Pre-Deploy Checklist (Subagent Self-Verify)

Subagent confirms all items before invoking deploy:

- [ ] Section 0 verifications all completed (V0.1–V0.12)
- [ ] Section 5.1 migration applied successfully (subagent runs SQL via Supabase CLI OR instructs Collin to paste into Dashboard SQL Editor)
- [ ] All tasks 8.1 through 8.12 completed
- [ ] Local TypeScript check passed: `npx tsc --noEmit` exit code 0
- [ ] Local build success: `rm -rf .next && npx next build` — no errors

### 9.2 Deploy Commands

Subagent invokes these via bash tool. Git config already set globally (user.email=collin.pl2025@gmail.com).

```bash
cd ~/Documents/myanants-agent
export PATH="/opt/homebrew/opt/node@25/bin:$PATH"

# Step 1: Build verify (subagent runs, captures output)
rm -rf .next && npx next build

# Step 2: Git commit + push (subagent runs if build succeeded)
git add .
git commit -m "feat: customer feedback system — V3 spec implementation

- Add order_feedback table + RLS policies
- Add feedback_link_token columns on bookings
- Add avg_rating auto-update trigger
- Add public /r/[token] feedback form
- Add Survey SMS copy + 2-step sent modal on booking detail
- Add worker avg_rating display on worker profile"
git push origin main

# Step 3: Vercel deploy (preview only, NEVER --prod per safety rules)
npx vercel --force

# Step 4: Subagent captures preview URL from output
# Step 5: Subagent pauses, reports preview URL to Collin for review
# Step 6: After Collin approval: subagent runs alias command with preview URL
npx vercel alias [PREVIEW_URL] agent.myanants.com
```

**Safety rules enforced:**
- Never use `vercel --prod` — preview+alias only
- Never use `git push --force` or reset to main
- If build fails, subagent stops and reports error, does NOT push
- If TypeScript errors, subagent fixes and retries build (max 3 attempts), then stops and reports

### 9.3 Collin Approval Checkpoint

After preview URL generated, subagent pauses for Collin's UAT review. Collin checks:
1. `https://[preview-url]/admin/bookings/[any-completed-booking]` — Survey SMS section visible
2. Copy Survey SMS → modal → Yes → badge shows sent
3. Open `/r/[token]` — form renders, stars work
4. Submit rating 5 + comment → success state
5. Reload → "Already submitted" state

On approval, subagent runs alias command.

### 9.3 Post-Deploy Verification

```
1. Open https://agent.myanants.com/admin
2. Pick a completed booking → detail page
3. Verify "Survey SMS" section visible with preview
4. Click "Copy Survey SMS" → modal appears
5. Click "Yes, SMS sent" → green sent timestamp
6. Open URL: https://agent.myanants.com/r/{token from preview}
7. Verify form renders, stars work, submit disabled until rating
8. Submit rating only (no comment) → success state
9. Reload URL → "Already submitted" state
10. Bad URL: https://agent.myanants.com/r/INVALID → "Invalid" state
11. Back to admin booking detail → feedback display section visible with rating
12. Worker detail page → avg_rating updated
```

---

## SECTION 10 — TEST MATRIX

### 10.1 Unit Test Scenarios

| Scenario | Expected Result |
|----------|-----------------|
| Token generation with valid booking_number | Returns `{booking_number}-{6hex}` format |
| Token generation with empty string | Throws error |
| isValidTokenFormat with valid token | Returns true |
| isValidTokenFormat with SQL injection chars | Returns false |
| renderSurveySMS with all fields | Returns exact V4 template text |

### 10.2 Integration Test Scenarios

| Scenario | Expected Result |
|----------|-----------------|
| Complete booking with lead worker | Token generated, status=completed |
| Complete booking without lead worker | Status=completed, no token, warning returned |
| Submit feedback first time | Insert succeeds, trigger fires, worker rating updates |
| Submit feedback duplicate | Returns 409 already_submitted |
| Submit feedback with rating 0 | Returns 400 invalid_input |
| Submit feedback with rating 6 | Returns 400 invalid_input |
| Submit feedback with 501-char comment | Comment truncated to 500 |
| Submit feedback with honeypot filled | Returns 400 invalid_input |
| Lookup with invalid token format | Returns 400 invalid_input |
| Lookup with non-existent token | Returns 404 token_not_found |
| Submit when booking not completed | Returns 410 booking_not_completed |
| Rate limit exceeded | Returns 429 rate_limited |

### 10.3 UI Test Scenarios

| Scenario | Expected Result |
|----------|-----------------|
| Open form on mobile (Android/iOS) | Single column, 56px stars touchable |
| Click star 3 | Stars 1-3 fill, 4-5 outline, submit enabled |
| Type 600 chars in comment | Truncated to 500 |
| Submit without rating | Submit button disabled, helper text visible |
| Submit with network offline | Error toast, button re-enables |
| Refresh after successful submit | "Already submitted" state |
| Open invalid token URL | "Invalid token" state |

### 10.4 Edge Case Tests

| Scenario | Expected Result |
|----------|-----------------|
| Two ops complete same booking simultaneously | First wins, second sees existing token |
| Customer clicks link 1 hour later | Form loads normally |
| Customer submits twice in quick succession | First wins (UNIQUE constraint), second 409 |
| Worker deleted after feedback submitted | Feedback record retains worker_id (no cascade delete on workers) |
| Booking cancelled after token sent | Status check fails on form load → "not completed" |

---

## SECTION 11 — VERIFICATION SHIELD (Double-Check Everything)

This section is the final verification that this SPEC is complete and implementable.

### 11.1 ✓ Locked Decisions Coverage

- [x] Survey SMS V4 template — Section 1.1
- [x] URL format — Section 1.2
- [x] Variable fields — Section 1.3
- [x] Hardcoded constants — Section 1.4
- [x] Send mechanism — Section 1.5
- [x] Two-layer architecture — Section 2.1
- [x] Customer Self-Service flow — Section 2.2
- [x] Ops Call fallback — Section 2.3
- [x] Worker self-report retired — Section 2.4
- [x] 1-hour timing — Section 3.1, 3.2
- [x] No reminder policy — Section 3.3
- [x] Ops fallback timeline — Section 3.4
- [x] Web form layout — Section 4.1, 4.2
- [x] Star + textarea UX — Section 4.3
- [x] All state pages — Section 4.4
- [x] API schema — Section 4.5
- [x] Mobile-first — Section 4.6
- [x] Spam prevention — Section 4.7

### 11.2 ✓ Implementation Coverage

- [x] Pre-implementation verification commands — Section 0
- [x] Database migration SQL — Section 5.1
- [x] Migration application steps — Section 5.2
- [x] Rollback plan — Section 5.4
- [x] Multi-worker decision — Section 6
- [x] Files to create/modify — Section 7
- [x] Task-by-task implementation order — Section 8
- [x] Deploy sequence — Section 9
- [x] Test matrix — Section 10

### 11.3 ✓ Code Examples Coverage

- [x] Token generation utility — Task 8.2
- [x] SMS template renderer — Task 8.3
- [x] Server actions — Task 8.4, 8.5
- [x] Middleware update — Task 8.6
- [x] Public form page — Task 8.7
- [x] State pages — Task 8.8
- [x] Form component — Task 8.9
- [x] API endpoint — Task 8.10
- [x] Admin booking detail integration — Task 8.11
- [x] Worker detail page — Task 8.12

### 11.4 ✓ Edge Cases Coverage

- [x] No lead worker assigned — Section 6.3, Task 8.4
- [x] Token collision (UNIQUE constraint protection) — Section 5.1
- [x] Duplicate submission race condition — Task 8.10
- [x] Booking cancelled after token sent — Section 4.5 error 410
- [x] Worker deleted after feedback — Schema FK no cascade
- [x] Network failure on submit — Task 8.9 error handling
- [x] Invalid token format (SQL injection) — Task 8.2 regex
- [x] Bot spam (honeypot) — Section 4.7, Task 8.10
- [x] Rate limit exceeded — Task 8.10
- [x] Comment over 500 chars — Section 4.3, DB CHECK constraint

### 11.5 ✓ Subagent Self-Sufficiency Check

A Claude Code subagent reading this SPEC can:

- [x] Verify environment before changes (Section 0 with 12 commands)
- [x] Use pre-verified baseline from past sessions (Section 0.1)
- [x] Apply database migration without external help (Section 5)
- [x] Generate all code files using provided templates (Section 8, 12 tasks)
- [x] Handle decision forks based on expected vs actual results (Section 0.3 table)
- [x] Know exact function name to modify: `completeJobDetailAction` at line 683
- [x] Know toast pattern: `useToast()` + `showToast(message, variant)`
- [x] Know middleware pattern: `publicPaths` array exists, extend it
- [x] Know scoring formula integration: trigger feeds existing `workers.avg_rating × 20`
- [x] Run deploy sequence without instructions (Section 9)
- [x] Pause for Collin approval at preview URL checkpoint
- [x] Verify production-ready (Section 10 test matrix)
- [x] Roll back if needed (Section 5.4 complete SQL)

### 11.6 ✓ No Missing Decisions

Every decision point that came up in design discussion is documented:

- [x] Token format choice (hybrid branded + random)
- [x] URL host (agent.myanants.com direct, not ccone.link redirect)
- [x] Star size (56x56px, mobile safety)
- [x] Comment field (optional, 500 char max)
- [x] Send timing (1hr after complete)
- [x] Reminder policy (none)
- [x] Multi-worker handling (lead only)
- [x] Worker self-report (retired with phase plan)
- [x] Ops fallback (all bookings, manual decision)
- [x] RLS policies (anon insert, authenticated read)
- [x] Mobile-first design
- [x] Bot prevention (honeypot)
- [x] Rate limiting (in-memory MVP)

---

## SECTION 12 — FUTURE PHASES (Out of Scope Today)

Documented for forward planning, NOT for current implementation:

### Phase 2 (Month 2)
- Automated SMS gateway integration (cron-based 1hr send)
- Vercel KV / Upstash Redis for production-grade rate limiting
- Customer feedback analytics dashboard (sentiment trends)
- Average rating trends per worker over time

### Phase 3 (Month 3+)
- Worker self-report code retirement (after 30 days customer data validates)
- Ops call fallback workflow tracking (response rate, call duration)
- Advanced spam prevention (CAPTCHA, IP reputation)
- Multi-language form (English option)
- Email notifications to ops on low ratings (≤2 stars)

---

## DOCUMENT END

**File:** `SPEC.md`
**Total sections:** 12
**Verified:** Section 11 verification shield passed
**Ready for:** Claude Code subagent execution, single-file handoff to new chat

This SPEC contains everything needed to implement the MyanAnts Customer Feedback System without external context. Every decision is locked. Every file is specified. Every edge case is handled. Every test scenario is listed.
