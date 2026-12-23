# B-SPEC-API — Sub-Batch B / Task 8.10 (API Endpoint)

**Version:** B-SPEC-API v1 (Apr 28, 2026)
**Parent batch:** Sub-Batch B (Public Surface, V3 SPEC §9.2)
**Sibling sub-SPECs:** `B-SPEC-UI-STATES.md`, `B-SPEC-UI-FORM.md`
**Predecessor handoffs:** `A1-HANDOFF.md`, `A2-HANDOFF.md`
**Authority order:** B-SPEC-API > V3.8 PROTECTIONS > V3 SPEC

---

## SECTION 1 — GOAL

Ship `POST /api/feedback` route handler that validates customer feedback submissions, enforces rate limits and duplicate guards, and persists rows to `order_feedback` table — letting the DB trigger (`trg_update_worker_rating`, A1-shipped) cascade-update worker ratings and `bookings.feedback_received_at` automatically.

---

## SECTION 2 — SCOPE

### Files

| Path | Action | Lines | Status |
|---|---|---|---|
| `app/api/feedback/route.ts` | NEW | ~116 (V3 SPEC §8.10 lines 1311–1426) | does not exist |

### Worktree

```
.claude/worktrees/feedback-api
└── feature/feedback-batch-b-api
```

### IN scope
- POST handler exporting `async function POST(req: NextRequest)`
- In-memory per-IP rate limit (10/hr, V3 SPEC §4.7 line 465)
- Honeypot bot detection (V3 SPEC §4.7 line 463)
- Token format validation via `isValidTokenFormat` (A1 utility)
- Rating integer 1–5 validation
- Comment trim + 500-char slice
- Booking lookup via `supabaseAdmin` with narrow `.select()`
- Status guard (`completed`)
- `feedback_received_at` non-null guard (already-submitted)
- Lead worker derivation (no-lead → 500)
- INSERT into `order_feedback` with `source: 'self_service'`, `ip_address`, `user_agent`
- Atomic duplicate catch via `UNIQUE` constraint (PostgreSQL error code `23505`)

### OUT of scope (sibling sub-SPECs / Batch C)
- UI components (`B-SPEC-UI-STATES`, `B-SPEC-UI-FORM`)
- Vercel KV rate-limit upgrade (V3 SPEC §4.7 future, not Batch B)
- Manual `bookings.feedback_received_at` UPDATE — **forbidden** (see Contract D)
- Booking detail page wiring (Batch C Task 8.11)

### NEW directory creation

```bash
mkdir -p app/api/feedback
```

---

## SECTION 3 — CONSTRAINTS

### V3.8 PROTECTIONS PRESERVE

Per V3.7 P1.6 (Tasks 8.7–8.10): **NEW files only, no PRESERVE concerns.** No existing file in repo will be modified by this sub-SPEC.

### Mandatory mitigations

1. **Pattern A2-1 (sed byte-copy)** — A2-HANDOFF Lesson 9 + V3.7 P1.6 inheritance. Code block contains no Myanmar Unicode (Task 8.10 is ASCII TypeScript), but Pattern A2-1 still applies for byte-perfect SPEC fidelity:
   ```bash
   sed -n '1311,1426p' .spec/current/feedback-system/SPEC.md > app/api/feedback/route.ts
   ```
   Verify byte-perfect via:
   ```bash
   diff <(sed -n '1311,1426p' .spec/current/feedback-system/SPEC.md) app/api/feedback/route.ts
   # Expect EMPTY output
   ```

2. **No new dependencies** — only stdlib + existing project imports. Imports must resolve to: `next/server` (Next 14 stdlib), `@/lib/supabase` (existing, A1-verified V0.14), `@/lib/feedback-token` (A1-shipped).

3. **No console.error / console.warn in route handler** — V3.7 P4.4 Item 13 always active for Batch B.

4. **Trigger awareness** — see Contract D (Section 4.4). Handler does NOT manually UPDATE bookings.

### Out-of-bounds files (RED zone reminder)

Per `AGENTS.md`: webhook handlers, pricing calc, auth/middleware, RLS migrations, `.env`, `vercel.json` — DO NOT touch. This sub-SPEC has no reason to go near any of them.

---

## SECTION 4 — PRIOR DECISIONS

### A1+A2 lessons inherited

- **Lesson 1** — `npx tsx -e` not `node -e` for any inline TypeScript test
- **Lesson 4** — actually run each verification, no false attestation
- **Lesson 6** — halt and ask on ambiguous/off-topic input
- **Lesson 7** — atomic save via Write tool, never heredoc for spec files (P11.6)
- **Lesson 8** — explicit grep for new identifier name BEFORE create:
  ```bash
  ls app/api/feedback/route.ts 2>/dev/null  # expect: ENOENT
  grep -rn "POST.*feedback\|/api/feedback" app/api/ 2>/dev/null  # expect: 0 hits outside spec
  ```
- **Lesson 9** — Myanmar Unicode never via LLM retyping (N/A here — file is ASCII; pattern still applied for consistency)
- **Pattern A2-1** — sed byte-copy + diff verification (mandatory for SPEC-verbatim ship)

### Cross-SPEC contracts inherited

#### Contract A (this sub-SPEC ships) — API request/response shape

This sub-SPEC owns Contract A. Sibling `B-SPEC-UI-FORM` consumes via `fetch('/api/feedback', { method: 'POST', body: JSON.stringify({...}) })`.

**Request body:**
```ts
{ token: string, rating: number, comment?: string, honeypot: string }
```

**Response shapes (status code → body):**

| Status | Body | When |
|---|---|---|
| 200 | `{ success: true }` | INSERT succeeded; trigger fires |
| 400 | `{ error: 'invalid_input' }` | honeypot filled, bad token format |
| 400 | `{ error: 'invalid_input', detail: 'rating must be 1-5' }` | rating out of range / non-integer |
| 404 | `{ error: 'token_not_found' }` | no booking matches token (or lookup error) |
| 409 | `{ error: 'already_submitted' }` | feedback_received_at non-null OR `23505` UNIQUE violation |
| 410 | `{ error: 'booking_not_completed' }` | status !== `'completed'` |
| 429 | `{ error: 'rate_limited' }` | per-IP 10/hour exceeded |
| 500 | `{ error: 'server_error' }` | catch-all (try/catch outer); `{ error: 'server_error', detail: 'no lead worker' }` for missing lead |

**Header reads:** `x-forwarded-for` (IP, take first comma-split), `user-agent` (UA stored on row).

#### Contract D (this sub-SPEC honors) — Trigger awareness (V3 SPEC §5.1.4)

A1-shipped trigger `trg_update_worker_rating` fires AFTER INSERT on `order_feedback` and updates **two** rows automatically:
1. `workers.avg_rating` + `workers.total_feedback_count` (recomputed from `order_feedback` aggregate)
2. **`bookings.feedback_received_at = now()`**

**API rule:** route.ts MUST NOT issue `supabaseAdmin.from('bookings').update({ feedback_received_at: ... })`. The trigger does it. Manual UPDATE = redundant, race-prone, and would be flagged by reviewer.

A1-HANDOFF Section 1 confirmed trigger applied + visible in Supabase Dashboard. No re-verification needed.

### Decisions locked at sub-SPEC author time

1. **No `?? []` defensive fallback on `booking.assignments`** — V3 SPEC §8.10 line 1392 uses `(booking.assignments as any[])?.find(...)` with optional chaining on the cast. A2-HANDOFF Issue #2 (`?? []` carry-forward) is scoped to Batch C Task 8.11 wiring of `submitOpsFeedbackAction`, NOT Batch B. Pattern A2-1 byte-copy preserves V3 SPEC verbatim.
2. **Rate limit storage = in-memory `Map`** — V3 SPEC §4.7 line 465 explicit MVP; Vercel KV upgrade deferred. Single-instance state acceptable for current test-page traffic per A2-HANDOFF Section 6.
3. **No structured logging library** — `console.log`/`console.error` not added; use `NextResponse` body for error signaling. Reviewer Item 13 (no new console.error) enforced.

---

## SECTION 5 — TASK BREAKDOWN

### Step 1 — Pre-flight verification

```bash
# Lesson 8 — collision check
ls app/api/feedback 2>/dev/null && echo "DIR EXISTS — STOP" || echo "OK clean"
grep -rn "POST.*feedback\|api/feedback" app/api/ 2>/dev/null | grep -v node_modules

# A1 utility availability
ls lib/feedback-token.ts && grep -n "isValidTokenFormat" lib/feedback-token.ts
# Expect: file exists, export found

# A1-verified imports
grep -n "export.*supabaseAdmin" lib/supabase.ts
# Expect: line 34 (per A2-HANDOFF V0.14)
```

If `app/api/feedback/` already exists → HARD STOP, report (Lesson 8 collision protocol).

### Step 2 — Directory create

```bash
mkdir -p app/api/feedback
```

### Step 3 — Pattern A2-1 byte-copy

```bash
sed -n '1311,1426p' .spec/current/feedback-system/SPEC.md > app/api/feedback/route.ts
```

### Step 4 — Byte-perfect diff verification

```bash
diff <(sed -n '1311,1426p' .spec/current/feedback-system/SPEC.md) app/api/feedback/route.ts
# Expect: EMPTY output (zero diff)
```

If diff non-empty → HARD STOP, do not proceed.

### Step 5 — Compile-time verification

```bash
npx tsc --noEmit
# Expect: exit 0, no new errors
```

### Step 6 — Build verification

```bash
rm -rf .next && npx next build
# Expect: build clean. The 2 inherited PayrollClient useMemo warnings (A1-HANDOFF Section 7) are NOT regressions — Reviewer Item 13 baseline.
```

### Step 7 — Self-test (Lesson 1 — `npx tsx`)

```bash
# Token format validation reused from A1; sanity check it still imports cleanly:
npx tsx -e "import('./lib/feedback-token').then(m => { console.log(m.isValidTokenFormat('MA-1234-A1B2C3') === true ? 'OK' : 'FAIL') })"
# Expect: OK
```

### Step 8 — Commit

```bash
git add app/api/feedback/route.ts
git commit -m "feat(feedback): API endpoint POST /api/feedback (Task 8.10)

Sub-Batch B / B-SPEC-API. Byte-perfect Pattern A2-1 byte-copy from
V3 SPEC §8.10 lines 1311-1426. Trigger awareness Contract D honored
(no manual bookings.feedback_received_at UPDATE).

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

### Step 9 — Push to feature branch

```bash
git push origin feature/feedback-batch-b-api
```

Do NOT merge to main. Orchestrator handles merge sequence after reviewer cross-SPEC pass.

---

## SECTION 6 — VERIFICATION CRITERIA

### V3.7 P4.4 Batch B 5 ACTIVE items (must all PASS)

| # | Item | Verify |
|---|---|---|
| 1 | Scope | `git diff main --name-only` returns exactly `app/api/feedback/route.ts` |
| 2 | Deletions | `git diff main --stat` shows 0 deletions |
| 10 | TypeScript | `npx tsc --noEmit` exit 0 |
| 11 | Build | `npx next build` clean (2 inherited PayrollClient warnings = baseline, not regression) |
| 13 | No new console.error/warn | `grep -n "console\." app/api/feedback/route.ts` returns 0 hits |

### Sub-SPEC-specific extras

- **Pattern A2-1 verification** — `diff` against SPEC §8.10 lines 1311–1426 = EMPTY
- **Imports resolve** — `next/server`, `@/lib/supabase`, `@/lib/feedback-token` all importable (typecheck implies)
- **Trigger awareness** — `grep -n "from('bookings').update" app/api/feedback/route.ts` returns 0 hits (Contract D)
- **Honeypot present** — `grep -n "honeypot" app/api/feedback/route.ts` returns ≥ 1 hit
- **23505 catch present** — `grep -n "23505" app/api/feedback/route.ts` returns 1 hit

---

## SECTION 7 — ACCEPTANCE TEST

### Pre-deploy curl tests (against `npm run dev` localhost:3000 OR preview URL)

```bash
BASE=http://localhost:3000  # or preview URL post-deploy

# Test 1 — Honeypot trap (bot)
curl -sX POST $BASE/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"token":"MA-1234-A1B2C3","rating":5,"honeypot":"http://spam.com"}'
# Expect: 400 {"error":"invalid_input"}

# Test 2 — Invalid token format
curl -sX POST $BASE/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"token":"bad token!","rating":5,"honeypot":""}'
# Expect: 400 {"error":"invalid_input"}

# Test 3 — Rating out of range
curl -sX POST $BASE/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"token":"MA-1234-A1B2C3","rating":7,"honeypot":""}'
# Expect: 400 {"error":"invalid_input","detail":"rating must be 1-5"}

# Test 4 — Token not found (validly formatted but no DB row)
curl -sX POST $BASE/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"token":"MA-9999-XXXXXX","rating":5,"honeypot":""}'
# Expect: 404 {"error":"token_not_found"}
```

### V3 SPEC line 1680 mandate — non-existent valid-format token

V3.7 P5.5 reinforces: `MA-9999-XXXXXX` test must return 404 (Test 4 above). This is the Batch B UAT gate.

### Trigger downstream verification (orchestrator runs after merge)

After a real successful submission (Batch C end-to-end UAT), verify:
```sql
-- Worker rating recomputed
SELECT id, avg_rating, total_feedback_count FROM workers WHERE id = '<lead-worker-uuid>';

-- Booking marked received
SELECT booking_number, feedback_received_at FROM bookings WHERE id = '<booking-uuid>';
-- Expect: feedback_received_at populated automatically (trigger §5.1.4)
```

---

## SECTION 8 — STOP CONDITIONS

Apply all V3.7 P7 stop conditions. Plus sub-SPEC-specific:

| Trigger | Action |
|---|---|
| `app/api/feedback/` already exists | HARD STOP. Report. Lesson 8 collision protocol. |
| Pattern A2-1 `diff` non-empty | HARD STOP. Do not commit. Re-extract source range, re-run. |
| `npx tsc --noEmit` errors in route.ts | HARD STOP. Investigate import paths (V0.14 — supabaseAdmin export). |
| `lib/feedback-token.ts` missing | HARD STOP. A1 utility absent. Report (A1 ship regression). |
| Reviewer Item 13: new console.* added | HARD STOP. Remove before commit. |
| Reviewer Item 1: scope leak (any file other than `app/api/feedback/route.ts` in diff) | HARD STOP. `git restore` + re-stage. |
| Manual `bookings.update({ feedback_received_at })` detected | HARD STOP. Contract D violation. Remove and re-commit. |
| External merge surprise on `feature/feedback-batch-b-api` (per A1 Lesson 3) | HARD STOP. Verify message + author. Do not panic-rollback. |
| Wrong-paste / off-topic input from orchestrator (Lesson 6) | HALT and ask. Do not guess. |

### Reviewer fail-loop budget

3 fix iterations max. After 3 reviewer FAILs on the same item → STOP, escalate to orchestrator.

---

End of B-SPEC-API v1
