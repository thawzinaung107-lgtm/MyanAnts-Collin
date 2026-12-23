# B-SPEC-UI-FORM — Sub-Batch B / Tasks 8.7 + 8.9 (Public Form Page + Form Component)

**Version:** B-SPEC-UI-FORM v1 (Apr 28, 2026)
**Parent batch:** Sub-Batch B (Public Surface, V3 SPEC §9.2)
**Sibling sub-SPECs:** `B-SPEC-API.md` (provides Contract A), `B-SPEC-UI-STATES.md` (provides Contract B)
**Predecessor handoffs:** `A1-HANDOFF.md`, `A2-HANDOFF.md`
**Authority order:** B-SPEC-UI-FORM > V3.8 PROTECTIONS > V3 SPEC

---

## SECTION 1 — GOAL

Ship the customer-facing feedback form at `/r/[token]` — a server-rendered token-validation + booking-lookup page (`page.tsx`) routing to the appropriate state surface or to a client-side `FeedbackForm` (`FeedbackForm.tsx`) that captures rating + comment + honeypot and submits to `POST /api/feedback`.

---

## SECTION 2 — SCOPE

### Files

| Path | Action | Lines | Status |
|---|---|---|---|
| `app/r/[token]/page.tsx` | NEW | ~51 (V3 SPEC §8.7 lines 941–991) | does not exist |
| `app/r/[token]/FeedbackForm.tsx` | NEW | ~210 (V3 SPEC §8.9 lines 1094–1303) | does not exist |
| `app/r/[token]/StatePages.tsx` | **STUB** (deleted at merge) | ~12 (4 stub functions returning null) | created in worktree, replaced at main merge |

### Worktree

```
.claude/worktrees/feedback-ui-form
└── feature/feedback-batch-b-ui-form
```

### IN scope
- `page.tsx`: server component, `dynamic = 'force-dynamic'`, token format validation, supabaseAdmin booking lookup with **strict RLS column whitelist** (Contract C), state routing, lead worker derivation with `'အကူ'` fallback, `FeedbackForm` mount with prop pass
- `FeedbackForm.tsx`: client component (`'use client'`), useState (rating, comment, honeypot, submitting, submitted, error), handleSubmit fetch to `/api/feedback`, brand header + booking info card, 5-star selector (56×56px touch target), comment textarea + char counter, hidden honeypot input, disabled-helper text, submit button, error display, SuccessState mount on success
- **Stub `StatePages.tsx`** for parallel-dev typecheck (Decision 2)

### OUT of scope (sibling sub-SPECs / Batch C)
- Real `StatePages.tsx` implementation — `B-SPEC-UI-STATES` ships it; UI-FORM stub is replaced at merge
- `POST /api/feedback` route handler — `B-SPEC-API` ships it; consumed via HTTP only
- Booking detail page wiring (Batch C Task 8.11)
- Worker detail page (Batch C Task 8.12)
- Vercel KV rate limit (deferred future)
- Token TTL / expiry logic (no schema column; out of scope per Decision 1)

### NEW directory creation

```bash
mkdir -p "app/r/[token]"
```

(Quote brackets in shell.)

### Decision 2 — Stub strategy (locked Apr 28)

Stub `StatePages.tsx` exists ONLY in this worktree to enable independent typecheck during parallel dev. At main-branch merge time, `B-SPEC-UI-STATES`'s real `StatePages.tsx` (already merged second per merge sequence) overrides the stub.

**Stub content** (12 lines, ASCII only — no Myanmar Unicode in stubs):
```ts
// STUB — to be overridden by B-SPEC-UI-STATES merge. Do not ship to main.
export function AlreadySubmittedState() { return null }
export function InvalidTokenState() { return null }
export function BookingNotCompleteState() { return null }
export function SuccessState() { return null }
```

Stub-removal verified by orchestrator post-merge (see Section 7).

---

## SECTION 3 — CONSTRAINTS

### V3.8 PROTECTIONS PRESERVE

Per V3.7 P1.6 (Tasks 8.7–8.10): **NEW files only, no PRESERVE concerns.**

### Mandatory mitigations (CRITICAL)

1. **Pattern A2-1 (sed byte-copy) — MANDATORY for both `page.tsx` and `FeedbackForm.tsx`** — A2-HANDOFF Lesson 9 + Pattern A2-1. Both files contain Myanmar Unicode (`ဝန်ဆောင်မှုကို`, `ဘယ်လောက်ပေးချင်ပါသလဲ`, `★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်`, `Submit မ ဖြစ်ခဲ့ပါ`, etc.). LLM retyping is FORBIDDEN.

   ```bash
   # page.tsx
   sed -n '941,991p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/page.tsx"

   # FeedbackForm.tsx
   sed -n '1094,1303p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/FeedbackForm.tsx"
   ```

   Verify byte-perfect for both:
   ```bash
   diff <(sed -n '941,991p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/page.tsx"
   diff <(sed -n '1094,1303p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/FeedbackForm.tsx"
   # Expect EMPTY for both
   ```

2. **Stub `StatePages.tsx`** — Decision 2. Use Write tool atomic save (stub content is ASCII only, no Myanmar — Lesson 9 doesn't apply since no Burmese chars).

3. **RLS column whitelist (Contract C)** — V3 SPEC line 967–971 verbatim. Reviewer will byte-compare `.select(...)` projection.

4. **No new dependencies**.

5. **No `console.error` / `console.warn`**.

### Decision 1 inheritance — 4 components consumed

`page.tsx` imports: `InvalidTokenState`, `AlreadySubmittedState`, `BookingNotCompleteState` (3 used).
`FeedbackForm.tsx` imports: `SuccessState` (1 used).
Total imports across both files: 4 named imports — matching B-SPEC-UI-STATES's 4 named exports.

### Out-of-bounds files (RED zone reminder)

Per `AGENTS.md`: webhook handlers, pricing calc, auth/middleware, RLS migrations, `.env`, `vercel.json` — DO NOT touch.

---

## SECTION 4 — PRIOR DECISIONS

### A1+A2 lessons inherited (full set)

- **Lesson 1** — `npx tsx -e` for inline TS tests
- **Lesson 7** — atomic Write tool (stub file save only)
- **Lesson 8** — explicit grep for new identifier names BEFORE create:
  ```bash
  ls "app/r/[token]/page.tsx" "app/r/[token]/FeedbackForm.tsx" 2>/dev/null
  # Expect: both ENOENT
  grep -rn "FeedbackForm\|FeedbackPage" app/ 2>/dev/null | grep -v node_modules
  # Expect: 0 hits (or only references inside this sub-SPEC's files)
  ```
- **Lesson 9** — Myanmar Unicode never via LLM retyping. Pattern A2-1 sed byte-copy mandatory for `page.tsx` AND `FeedbackForm.tsx`.

### Cross-SPEC contracts

#### Contract A (consumed) — API request/response shape

`FeedbackForm.tsx` calls:
```ts
const res = await fetch('/api/feedback', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ token, rating, comment, honeypot })
})
```

Body shape: `{ token: string, rating: number, comment?: string, honeypot: string }` — matches B-SPEC-API Contract A request.

Response handling:
- `res.ok` (200) → `setSubmitted(true)` → `<SuccessState />`
- `!res.ok` → `setError(data.error ?? 'submit_failed')`
- catch network → `setError('network_error')`

#### Contract B (consumed) — StatePages exports

`page.tsx`:
```ts
import { InvalidTokenState, AlreadySubmittedState, BookingNotCompleteState } from './StatePages'
```

`FeedbackForm.tsx`:
```ts
import { SuccessState } from './StatePages'
```

4 named imports total. Stub provides these names returning `null` during parallel dev; UI-STATES real impl replaces at merge.

#### Contract C (this sub-SPEC honors) — RLS column whitelist (CRITICAL)

V3 SPEC line 967–971 verbatim. `page.tsx` `.select()` projection MUST be exactly:

```
id, booking_number, status, service_date, shift,
feedback_link_token, feedback_received_at,
assignments:booking_assignments(is_lead, worker:workers(name))
```

**Mitigates Issue #1** (A1+A2 carry-forward): RLS policy `anon_lookup_booking_by_token` restricts ROWS but NOT COLUMNS. Without column whitelist, anon would read `total_price`, `payment_ref`, `customer_id`, `cancelled_at`, `payment_method`, etc.

Reviewer byte-compares projection against SPEC line 967–971; if added or removed columns detected → HARD STOP.

### Decisions locked at sub-SPEC author time

1. **No `?? []` defensive fallback on `booking.assignments`** — V3 SPEC verbatim. Issue #2 (`?? []`) is Batch C Task 8.11 wiring scope, NOT Batch B. Pattern A2-1 byte-copy.
2. **Worker name fallback `'အကူ'`** — V3 SPEC line 980 verbatim (Burmese for "helper"). Used when no lead worker assigned.
3. **`force-dynamic`** — V3 SPEC line 950. No build-time caching of `/r/[token]` route.
4. **`'use client'` only on FeedbackForm.tsx** — `page.tsx` is server-side (calls supabaseAdmin). Reviewer enforces directive boundary.
5. **No `next/image` for stars** — Unicode stars (`★` / `☆`) per V3 SPEC line 1214. No image optimization needed.
6. **Honeypot field name = `website`** — V3 SPEC §4.7 line 463 + line 1251 verbatim. Bots target common form names.

---

## SECTION 5 — TASK BREAKDOWN

### Step 1 — Pre-flight verification

```bash
# Lesson 8 — collision check
ls "app/r/[token]/page.tsx" "app/r/[token]/FeedbackForm.tsx" 2>/dev/null && echo "FILE EXISTS — STOP" || echo "OK clean"
grep -rn "export default function FeedbackPage\|export default function FeedbackForm" app/ 2>/dev/null | grep -v node_modules
# Expect: 0 hits

# A1 utility availability
grep -n "isValidTokenFormat" lib/feedback-token.ts
# Expect: export found

# A1-verified imports
grep -n "export.*supabaseAdmin" lib/supabase.ts
# Expect: line 34
```

If any target file already exists → HARD STOP, report (Lesson 8).

### Step 2 — Directory create

```bash
mkdir -p "app/r/[token]"
```

### Step 3 — Pattern A2-1 byte-copy for `page.tsx`

```bash
sed -n '941,991p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/page.tsx"
```

### Step 4 — Byte-perfect diff verification (page.tsx)

```bash
diff <(sed -n '941,991p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/page.tsx"
# Expect: EMPTY
```

If non-empty → HARD STOP. Lesson 9 invariant.

### Step 5 — Contract C RLS whitelist verification

```bash
# Extract .select(...) block from page.tsx and compare to SPEC source
grep -A 4 "\.select(\`" "app/r/[token]/page.tsx"
# Expect output:
#       .select(`
#         id, booking_number, status, service_date, shift,
#         feedback_link_token, feedback_received_at,
#         assignments:booking_assignments(is_lead, worker:workers(name))
#       `)

# Negative check — forbidden columns
grep -E "total_price|payment_ref|customer_id|cancelled_at|payment_method" "app/r/[token]/page.tsx"
# Expect: 0 hits
```

If forbidden column found → HARD STOP. Issue #1 mitigation breached.

### Step 6 — Pattern A2-1 byte-copy for `FeedbackForm.tsx`

```bash
sed -n '1094,1303p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/FeedbackForm.tsx"
```

### Step 7 — Byte-perfect diff verification (FeedbackForm.tsx)

```bash
diff <(sed -n '1094,1303p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/FeedbackForm.tsx"
# Expect: EMPTY
```

### Step 8 — Stub StatePages.tsx (Decision 2)

Use Write tool atomic save (NOT sed; no Myanmar in stub). Content:

```ts
// STUB — to be overridden by B-SPEC-UI-STATES merge. Do not ship to main.
export function AlreadySubmittedState() { return null }
export function InvalidTokenState() { return null }
export function BookingNotCompleteState() { return null }
export function SuccessState() { return null }
```

Verify:
```bash
grep -c "STUB" "app/r/[token]/StatePages.tsx"
# Expect: 1 (the marker comment)

grep -cE "^export function (AlreadySubmittedState|InvalidTokenState|BookingNotCompleteState|SuccessState)" "app/r/[token]/StatePages.tsx"
# Expect: 4
```

### Step 9 — Compile-time verification

```bash
npx tsc --noEmit
# Expect: exit 0
# Stub return-null is valid React — typecheck should pass.
```

### Step 10 — Build verification

```bash
rm -rf .next && npx next build
# Expect: build clean. 2 inherited PayrollClient warnings = baseline.
```

### Step 11 — Contract A consumer check

```bash
# FeedbackForm calls /api/feedback
grep -n "fetch('/api/feedback'" "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 hit, POST method, JSON body { token, rating, comment, honeypot }

# Honeypot field name = 'website' (V3 SPEC verbatim)
grep -n 'name="website"' "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 hit (the hidden input)
```

### Step 12 — `'use client'` boundary check

```bash
grep -c "'use client'" "app/r/[token]/page.tsx"
# Expect: 0 (server component)

grep -c "'use client'" "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 (line 1, V3 SPEC line 1094)
```

### Step 13 — Myanmar Unicode visual sanity check (Lesson 9)

```bash
grep -c "ဝန်ဆောင်မှုကို" "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 (rating prompt)

grep -c "ပေးပြီးမှ submit လုပ်နိုင်ပါမည်" "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 (helper text)

grep -c "မြန်အံ့" "app/r/[token]/FeedbackForm.tsx"
# Expect: 1 (brand header)
```

If any count differs → HARD STOP. Lesson 9 violation suspected.

### Step 14 — Commit

```bash
git add "app/r/[token]/page.tsx" "app/r/[token]/FeedbackForm.tsx" "app/r/[token]/StatePages.tsx"
git commit -m "feat(feedback): /r/[token] page + FeedbackForm + stub StatePages (Tasks 8.7 + 8.9)

Sub-Batch B / B-SPEC-UI-FORM. Pattern A2-1 byte-copy for page.tsx
(V3 SPEC §8.7 lines 941-991) and FeedbackForm.tsx (V3 SPEC §8.9
lines 1094-1303). Contract C RLS column whitelist enforced.
StatePages.tsx is a STUB per Decision 2 — to be overridden at
B-SPEC-UI-STATES merge.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

### Step 15 — Push to feature branch

```bash
git push origin feature/feedback-batch-b-ui-form
```

Do NOT merge to main. Orchestrator handles merge sequence (UI-FORM merges 3rd, after API + UI-STATES).

---

## SECTION 6 — VERIFICATION CRITERIA

### V3.7 P4.4 Batch B 5 ACTIVE items (must all PASS)

| # | Item | Verify |
|---|---|---|
| 1 | Scope | `git diff main --name-only` returns exactly 3 paths (page.tsx, FeedbackForm.tsx, StatePages.tsx-stub) |
| 2 | Deletions | `git diff main --stat` shows 0 deletions |
| 10 | TypeScript | `npx tsc --noEmit` exit 0 |
| 11 | Build | `npx next build` clean (2 inherited PayrollClient warnings = baseline) |
| 13 | No new console.error/warn | `grep -n "console\." "app/r/[token]/"*.tsx` returns 0 hits |

### Sub-SPEC-specific extras

- **Pattern A2-1 verification (page.tsx)** — `diff` against SPEC §8.7 lines 941–991 = EMPTY
- **Pattern A2-1 verification (FeedbackForm.tsx)** — `diff` against SPEC §8.9 lines 1094–1303 = EMPTY
- **Contract C verification** — RLS column whitelist exact match; 0 forbidden columns
- **Contract A consumer verification** — fetch URL + body shape match B-SPEC-API
- **`'use client'` boundary** — 0 in page.tsx, 1 in FeedbackForm.tsx
- **Stub markers present** — `grep -c STUB StatePages.tsx` = 1
- **4 stub exports present** — Decision 2 invariant
- **Lesson 9 Myanmar Unicode counts** — Step 13 expectations all match

---

## SECTION 7 — ACCEPTANCE TEST

### Pre-deploy localhost render check (after all 3 sub-SPECs merged + alias deployed)

```bash
# Localhost dev server must be running
npm run dev &
sleep 5

# Test 1 — Invalid token format → InvalidTokenState
curl -sI http://localhost:3000/r/bad-format | head -1
# Expect: HTTP/1.1 200 (page renders InvalidTokenState; no auth redirect)

# Test 2 — Valid format but non-existent token → InvalidTokenState (V3 SPEC line 1680)
curl -sI http://localhost:3000/r/MA-9999-XXXXXX | head -1
# Expect: HTTP/1.1 200 (state page renders, NOT 404)
```

### Browser end-to-end UAT (manual, post-deploy + alias)

Pre-req: orchestrator generates seed booking + token via Supabase SQL.

1. **`/r/INVALID-FORMAT!`** → InvalidTokenState renders (Burmese message, brand header visible)
2. **`/r/MA-9999-XXXXXX`** (valid format, non-existent) → InvalidTokenState renders
3. **`/r/[real-token]` for booking with `status != 'completed'`** → BookingNotCompleteState renders
4. **`/r/[real-token]` for booking already submitted (feedback_received_at set)** → AlreadySubmittedState renders
5. **`/r/[real-token]` for valid completed booking, no prior feedback** → FeedbackForm renders:
   - Brand header `မြန်အံ့ · Since 2017`
   - Order #MA-NNNN line
   - Service date + worker name visible
   - 5 stars (☆ unselected) — touch target 56×56px
   - Submit disabled with helper text `★ ပေးပြီးမှ submit လုပ်နိုင်ပါမည်`
6. **Click star 3** → stars 1–3 fill (★, gold), 4–5 outline (☆), submit enabled (black)
7. **Type 600 chars in comment** → truncated to 500, counter `500/500` red
8. **Click Submit** → `POST /api/feedback`:
   - 200 → SuccessState renders (`✓ ကျေးဇူးတင်ပါတယ်ရှင့်`)
   - 409 → error toast `⚠ Submit မ ဖြစ်ခဲ့ပါ — Internet check ပြီး ပြန်ကြိုးစားပါ`
9. **Refresh after success** → AlreadySubmittedState renders (RLS blocks re-submit; trigger updated `feedback_received_at`)
10. **Honeypot field invisible to user** — `position: absolute; left: -9999px` per V3 SPEC line 1254

### Stub-removal merge gate (orchestrator runs post-UI-FORM merge to main)

```bash
# After all 3 feature branches merged to main:
grep "return null" "app/r/[token]/StatePages.tsx"
# Expect: 0 matches (UI-STATES real impl replaced stub)

grep "STUB" "app/r/[token]/StatePages.tsx"
# Expect: 0 matches

# Real Myanmar Unicode now present (UI-STATES merge):
grep -c "မြန်အံ့" "app/r/[token]/StatePages.tsx"
# Expect: 4 (per B-SPEC-UI-STATES Step 8)
```

If stub markers persist → HARD STOP. Merge order violated. Rollback + re-merge in correct sequence (API → UI-STATES → UI-FORM).

### V3.7 P5.5 Batch B UAT mandatory items serviced by this sub-SPEC

- V3 line 1680 non-existent valid-format token (`/r/MA-9999-XXXXXX` → InvalidTokenState) — **Test 2 above**
- Submission round-trip → trigger fires → `bookings.feedback_received_at` populated — **Test 8 above + DB SELECT**

---

## SECTION 8 — STOP CONDITIONS

Apply all V3.7 P7 stop conditions. Plus sub-SPEC-specific:

| Trigger | Action |
|---|---|
| Any of 3 target files already exists | HARD STOP. Report. Lesson 8 collision protocol. |
| Pattern A2-1 `diff` non-empty (page.tsx OR FeedbackForm.tsx) | HARD STOP. Do NOT commit. Re-extract via sed. |
| Step 5 forbidden RLS column detected | HARD STOP. Issue #1 + Contract C violation. |
| Step 5 RLS whitelist projection altered (added/removed/renamed columns vs V3 SPEC) | HARD STOP. Contract C violation. |
| Step 8 stub export count ≠ 4 | HARD STOP. Decision 2 violation. |
| Step 12 `'use client'` boundary wrong (in page.tsx OR missing in FeedbackForm.tsx) | HARD STOP. Server/client boundary violation. |
| Step 13 Myanmar Unicode counts mismatch | HARD STOP. Lesson 9 violation suspected. |
| Stub markers persist post-merge to main | HARD STOP. Merge order violated; rollback + re-merge. |
| `npx tsc --noEmit` errors | HARD STOP. Investigate import paths. |
| Reviewer Item 1: scope leak | HARD STOP. `git restore` + re-stage. |
| Manual `bookings.update({ feedback_received_at })` in any file | HARD STOP. Contract D violation (B-SPEC-API scope). |
| LLM retyping of Myanmar Unicode (any path) | HARD STOP. Lesson 9 absolute prohibition. |
| External merge surprise on `feature/feedback-batch-b-ui-form` | HARD STOP. Verify message + author (A1 Lesson 3). |
| Wrong-paste / off-topic input | HALT and ask (Lesson 6). |

### Reviewer fail-loop budget

3 fix iterations max. After 3 FAILs on the same item → STOP, escalate.

---

End of B-SPEC-UI-FORM v1
