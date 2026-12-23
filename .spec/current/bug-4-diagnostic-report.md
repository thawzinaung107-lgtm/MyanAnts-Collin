# Bug 4 + Bug 5a Trigger Diagnostic Report
Date: 2026-04-30
Production project: bjlqncedpbcoammqturn (verify in Supabase project switcher BEFORE running queries)

## Trigger Name (from migration grep)
Found in: `supabase/migrations/20260420_feedback_system.sql:74`
Exact name: `trg_update_worker_rating`
Attached to table: `order_feedback`
Function: `update_worker_rating_on_feedback()` (defined at `supabase/migrations/20260420_feedback_system.sql:47-71`)

Migration grep results (all triggers in repo):
- `supabase/migrations/20260326000000_init.sql:191` — `trg_bookings_updated_at` (unrelated, on `bookings`)
- `supabase/migrations/20260420000000_sms_hard_gate.sql:31` — `trg_enforce_sms_before_complete` (unrelated)
- `supabase/migrations/20260420_feedback_system.sql:74` — `trg_update_worker_rating` ← TARGET

Single definition for the target trigger — no rename or redefinition risk in repo. Last-definition-wins concern N/A.

---

## Diagnostic SQL (run in Supabase SQL Editor — project `bjlqncedpbcoammqturn`)

> ⚠️ Verify project switcher shows `bjlqncedpbcoammqturn` before running. Do NOT run on a non-prod project.

### Query A — Trigger existence + enabled state
```sql
SELECT tgname, tgrelid::regclass AS table_name, tgenabled,
       CASE tgenabled
         WHEN 'O' THEN 'enabled'
         WHEN 'D' THEN 'disabled'
         WHEN 'R' THEN 'replica only'
         WHEN 'A' THEN 'always'
       END AS state
  FROM pg_trigger
 WHERE tgname = 'trg_update_worker_rating';
```
Expected: 1 row, `state = 'enabled'`. Empty result OR disabled = root cause confirmed.

[paste Collin's SQL output here]

Verdict: PASS / FAIL — <interpretation>

If `tgenabled = 'D'` (disabled), recovery template (Lens 21):
```sql
ALTER TABLE order_feedback ENABLE TRIGGER trg_update_worker_rating;
```

If empty result (missing), recovery template:
```sql
-- Re-apply 20260420_feedback_system.sql lines 46-77 (function + CREATE TRIGGER block)
```

---

### Query B — Function definition (verify body matches migration)
```sql
SELECT pg_get_functiondef(p.oid) AS function_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE p.proname = 'update_worker_rating_on_feedback'
   AND n.nspname = 'public';
```
Expected: function body matches `supabase/migrations/20260420_feedback_system.sql:47-71`. Drift = root cause.

Reference body (from migration):
```sql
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
```

[paste Collin's SQL output here]

Verdict: MATCHES MIGRATION / DRIFT — <interpretation>

---

### Query C — Recent feedback vs worker stats (data integrity check)
```sql
SELECT f.id AS feedback_id,
       f.worker_id,
       f.rating,
       f.submitted_at,
       w.id AS worker_record,
       w.avg_rating,
       w.total_feedback_count
  FROM order_feedback f
  JOIN workers w ON w.id = f.worker_id
 ORDER BY f.submitted_at DESC
 LIMIT 10;
```
Expected: For each recent feedback row, `total_feedback_count` should reflect inclusion of that feedback. If feedback exists but worker `total_feedback_count = 0` or `avg_rating IS NULL` → trigger not firing.

[paste Collin's SQL output here]

Verdict: STATS CORRECT / STATS STALE — <which rows mismatch>

---

### Query D — `feedback_received_at` gating signal (Bug 5a dependency)
```sql
SELECT b.id,
       b.booking_number,
       b.feedback_link_token,
       b.feedback_received_at,
       f.id AS feedback_record,
       f.submitted_at AS feedback_submitted
  FROM bookings b
  LEFT JOIN order_feedback f ON f.booking_id = b.id
 WHERE b.feedback_link_token IS NOT NULL
 ORDER BY b.updated_at DESC
 LIMIT 10;
```
Expected: Bookings with a `feedback_record` should have `feedback_received_at IS NOT NULL`. NULL with feedback present = trigger's `UPDATE bookings SET feedback_received_at = now()` step failing.

[paste Collin's SQL output here]

Verdict: GATING WORKS / GATING BROKEN — <which rows have null received_at despite feedback present>

---

### Query E — RLS policies on `workers` table
```sql
SELECT policyname, cmd, qual::text, with_check::text
  FROM pg_policies
 WHERE tablename = 'workers';
```
Notes: trigger function runs as `SECURITY INVOKER` by default (caller's privileges), so RLS on `workers` could block the inner UPDATE if the inserting role (anon/authenticated) lacks an UPDATE policy. Look for an UPDATE policy that permits the role used by the feedback form submission.

[paste Collin's SQL output here]

Verdict: TRIGGER UNBLOCKED / RLS BLOCKS — <policy issue>

---

### Query F — Test trigger fire (READ-ONLY EXPLAIN simulation)

**Lens 17 prerequisite check** — run this first:
```sql
SELECT
  (SELECT COUNT(*) FROM bookings WHERE feedback_link_token IS NOT NULL) AS bookings_with_token,
  (SELECT COUNT(*) FROM workers) AS worker_count;
```
If either count = 0, SKIP Query F and report "Insufficient seed data for EXPLAIN simulation."

If counts > 0:
```sql
EXPLAIN (VERBOSE, ANALYZE FALSE)
INSERT INTO order_feedback (booking_id, worker_id, rating, submitted_at)
VALUES (
  (SELECT id FROM bookings WHERE feedback_link_token IS NOT NULL LIMIT 1),
  (SELECT id FROM workers LIMIT 1),
  5, now()
);
```
EXPLAIN-only (no actual insert). Plan should reference the trigger function call. Missing = trigger not attached.

[paste Collin's SQL output here OR "SKIPPED — insufficient seed data"]

Verdict: TRIGGER ATTACHED / NOT ATTACHED / SKIPPED

---

## Root Cause Conclusion
One of (1)-(5) hypotheses confirmed: <fill in after SQL outputs received>

Hypothesis menu:
1. Trigger missing in production (never applied)
2. Trigger present but `tgenabled <> 'O'` (manually disabled)
3. Trigger fires but RLS blocks the inner `UPDATE workers` step
4. Different `lead_id`/`worker_id` mapping than expected (function logic mismatch)
5. `feedback_received_at` column not being written by trigger (UPDATE bookings step failing)

## Recommended SPEC-4-FIX scope
Based on root cause:
- Hypothesis 1 (missing): re-apply migration ~5 min
- Hypothesis 2 (disabled): `ALTER TABLE order_feedback ENABLE TRIGGER trg_update_worker_rating;` ~2 min
- Hypothesis 3 (RLS blocks): policy adjustment migration (or convert function to `SECURITY DEFINER`) ~30 min
- Hypothesis 4 (mapping): trigger function logic fix ~30-60 min
- Hypothesis 5 (column write missing): trigger function fix ~30 min

---

## ⚠️ Implementor Note
Implementor (Claude Code in worktree) does NOT have Supabase credentials. SQL above is for Collin to run in Supabase SQL Editor against project `bjlqncedpbcoammqturn`. Paste outputs into this report's `[paste Collin's SQL output here]` slots, then return to Claude (chat) for analysis → SPEC-4-FIX scoping.
