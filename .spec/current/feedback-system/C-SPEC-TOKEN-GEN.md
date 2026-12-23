# C-SPEC-TOKEN-GEN — Sub-Batch C1 / Task 8.4

**Batch:** C (sub-spec 1 of 3)
**Task:** 8.4 — Modify Complete Booking Action (token generation)
**Doctrine:** V3.9 P9.3 sequential per-task ship (NOT Topology Z parallel — shared-file coupling on `app/admin/actions.ts`)
**Status:** Drafted Apr 28 2026, awaiting Implementor dispatch
**Risk Tier:** HIGH (production booking flow modification)
**Estimated cycle:** ~45-60 min Implementor + Reviewer + ship

---

## SECTION 1 — Reading Order (mandatory pre-flight)

1. `.spec/current/feedback-system/PROTECTIONS.md` (V3.9 — focus P1.4a, P11, P11.8)
2. `.spec/current/feedback-system/SPEC.md` (focus L781-840 Task 8.4)
3. `.spec/current/feedback-system/A1-HANDOFF.md` (Batch A ship outcomes — `lib/feedback-token.ts` shipped)
4. `.spec/current/feedback-system/A2-HANDOFF.md` (Section 9 carry-forward awareness — items 1-5)
5. **This file (C-SPEC-TOKEN-GEN.md) LAST** — overrides V3 SPEC + PROTECTIONS where conflicts exist

Where conflicts exist: this file > PROTECTIONS V3.9 > V3 SPEC.

---

## SECTION 2 — Scope (single function)

### Files modified
- `app/admin/actions.ts` (1 file, 1 function: `completeJobDetailAction`)

### NEW imports added (1)
- `import { generateFeedbackToken } from '@/lib/feedback-token'` (top of file)

### Function modified
- `completeJobDetailAction(bookingId: string)` at L1201 (current main `e2fc16f`)
  - Insert token generation block AFTER existing completion logic
  - Pre-`revalidatePath` call sequence at end of function

### NOT in scope
- Any other server action in `actions.ts` (P1.4a "ANY OTHER" blanket clause)
- Any other file in repo

---

## SECTION 3 — V3 SPEC verbatim source mapping

V3 SPEC.md L781-840 references `completeJobDetailAction at line ~683`. Current line is **L1201** (file grew ~520 lines since estimate per A2 Issue #7).

Approach used: **Approach B** per V3 SPEC L802-839 (existing function has multiple steps; ADD new step AFTER status='completed' update).

V3 SPEC L805-839 verbatim block (Pattern A2-1 byte-copy target) — lines 808-836 are the insert payload:

```typescript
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
```

### C1 OVERRIDE on V3 SPEC return type contract

**Issue:** Current `completeJobDetailAction` (L1201-1331) does NOT explicitly `return` anything — it implicitly returns `undefined`. V3 SPEC code adds explicit `return { success: true, warning: ... }` and `return { success: true }`.

**Decision:** Adopt V3 SPEC return shape verbatim. Callers currently ignore return value (page.tsx invokes without using result). Adding return values is non-breaking. Reviewer must verify no caller breaks.

**Insert point:** AFTER `revalidatePath('/admin/customers')` at L1330, BEFORE function close `}` at L1331. The V3 SPEC's "AFTER existing completion logic completes" allows placement after revalidate calls (revalidate is non-throwing fire-and-forget).

---

## SECTION 4 — PRESERVE (V3.9 P1.4a strict)

### Functions MUST NOT touch (P1.4a verbatim + "ANY OTHER" blanket clause)

| Function | Line | Reason |
|---|---|---|
| `cancelBookingDetailAction` | various | P1.4a explicit |
| `assignWorkerDetailAction` | various | P1.4a explicit |
| `confirmPaymentAction` | various | P1.4a explicit |
| `acceptWorkerAssignmentAction` | various | P1.4a explicit |
| `rejectWorkerAssignmentAction` | various | P1.4a explicit |
| `startJobAction` | various | P1.4a explicit |
| `getBookingByIdAction` | various | P1.4a explicit |
| `getActiveWorkersAction` | various | P1.4a explicit |
| `getCompletionContextAction` | L1341 | P1.4a "ANY OTHER" |
| `completeJobWithRatingAction` | L1376 | P1.4a "ANY OTHER" |
| `getFeedbackForBookingAction` | L2184 | P1.4a "ANY OTHER" + A2 ship |
| `markSurveySmsSentAction` | L2199 | P1.4a "ANY OTHER" + A2 ship |
| `submitOpsFeedbackAction` | L2214 | P1.4a "ANY OTHER" + A2 ship (Issue #2 ?? [] fix is C2 scope, NOT C1) |
| Every other server action | various | P1.4a blanket |

### Internal logic of `completeJobDetailAction` MUST NOT touch (P1.4a verbatim)

- P0.3 SMS Hard Gate (L1202-1222)
- Assignment fetch + affectedWorkerIds derivation (L1225-1233)
- Booking double-complete guard (L1236-1245)
- Package session deduct + rollback (L1247-1295)
- Status update to `'completed'` at L1298-1314
- booking_assignments status update (L1317-1321)
- `updateWorkerWorkStatusFromActiveBookings` loop (L1323-1325)
- All 4 `revalidatePath` calls (L1327-1330)
- Function signature `completeJobDetailAction(bookingId: string)` — no parameter or return type changes (return type widening from `void` to `{ success: true, warning?: string }` IS a contract widening; caller compatibility verified — see Section 3 OVERRIDE)
- Existing error handling

### File-top imports MUST NOT touch
- All existing imports (only ADD new `generateFeedbackToken` import)

### ONLY ADD
- 1 import at top: `import { generateFeedbackToken } from '@/lib/feedback-token'`
- ~28 lines of token gen block AFTER L1330 `revalidatePath('/admin/customers')`, BEFORE L1331 closing `}`

---

## SECTION 5 — Task breakdown (Pattern A2-1 byte-copy)

### Step 5.1 — Verify current state (V0.13 anchor)

```bash
grep -n "^export async function completeJobDetailAction" app/admin/actions.ts
# Expected: 1201:export async function completeJobDetailAction(bookingId: string) {

grep -n "^import.*from '@/lib/feedback-token'" app/admin/actions.ts
# Expected: empty (import not yet present in actions.ts)
```

If line drift > ±20 lines: HARD STOP, report new line.

### Step 5.2 — Add import at top of file

Locate existing import block (typically near L1-L20). Insert NEW line:

```typescript
import { generateFeedbackToken } from '@/lib/feedback-token'
```

Placement: alphabetically among existing `@/lib/*` imports. Reviewer verifies no duplicate.

### Step 5.3 — Insert token gen block

Locate L1330: `  revalidatePath('/admin/customers')`
Locate L1331: `}`

Insert BEFORE L1331 (after L1330):

```typescript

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
```

Note: Pattern A2-1 — copy this block byte-perfect from V3 SPEC L808-836 via `sed -n '808,836p' SPEC.md` to prevent LLM-retyping drift on Myanmar Unicode (this block has no Myanmar text but still apply Pattern A2-1 discipline for consistency).

### Step 5.4 — Self-test post-insert

```bash
# TypeScript pass
npx tsc --noEmit 2>&1 | tail -10
echo "TSC_EXIT=$?"

# Build pass (full)
rm -rf .next && npx next build 2>&1 | tail -20
echo "BUILD_EXIT=$?"

# Token regex self-test (V0.23)
node -e "const {generateFeedbackToken, isValidTokenFormat} = require('./lib/feedback-token'); for (let i=0; i<20; i++) { const t = generateFeedbackToken('MA-1234'); if (!isValidTokenFormat(t)) { console.error('FAIL:', t); process.exit(1); } } console.log('PASS: 20/20 tokens valid');"
```

All 3 must pass before Implementor commit.

---

## SECTION 6 — Cross-SPEC contracts

### Contract G — Token format regex match (A1 ship → C1)

| Direction | Owner | Requirement |
|---|---|---|
| Generator | C1 produces tokens via `generateFeedbackToken(booking.booking_number)` | Output must satisfy `lib/feedback-token.ts:isValidTokenFormat()` regex `/^[A-Z0-9-]+$/` with length 9-30 |
| Validator | A1-shipped `lib/feedback-token.ts` (V3.7 P1.2 OVERRIDE: suffix uppercased) | Same regex |

**Self-verification:** Step 5.4 token regex self-test above (20 random tokens, all must pass `isValidTokenFormat`).

**If self-test fails:** HARD STOP. Either generator output drifted or validator regex changed. Investigate before proceeding.

### Contract C2-dependency (forward-looking, NOT C1 enforcement)

C2 sub-SPEC depends on `bookings.feedback_link_token` being populated by C1 ship. This contract is C2's read-side concern. C1 only ensures the write path works.

---

## SECTION 7 — Verification shield (V3.7 P4.4 ACTIVE items)

### Reviewer checklist (5 ACTIVE items)

| # | Check | Pass criterion |
|---|---|---|
| 1 (Scope) | `git diff main --name-only` | exactly 1 file: `app/admin/actions.ts` |
| 2 (Deletions) | `git diff main --stat` | NO deletions (insertions only) |
| 10 (TSC) | `npx tsc --noEmit` | exit 0 |
| 11 (Build) | `npx next build` | exit 0; tolerance: 2 inherited PayrollClient warnings only |
| 13 (No new console.error/warn) | `git diff main \| grep "^+" \| grep -E "console\\.(error\|warn)\\("` | 2 NEW console.* lines acceptable (V3 SPEC verbatim L821 console.warn + L833 console.error). Reviewer documents as SPEC-authorized. |

### Pattern A2-1 byte-perfect

```bash
sed -n '805,839p' .spec/current/feedback-system/SPEC.md > /tmp/c1-spec-extract.txt
# Diff vs the inserted block in app/admin/actions.ts (lines TBD post-insert)
# Expected: empty diff OR documented import path adjustments only
```

### Token regex match

20-iteration self-test (Step 5.4) must pass 20/20.

### crypto.randomBytes import correctness

`lib/feedback-token.ts` already imports `randomBytes` from `crypto`. C1 does NOT add this import — only adds `generateFeedbackToken` named import from `@/lib/feedback-token`.

### completeJobDetailAction signature compatibility

```bash
grep -A1 "^export async function completeJobDetailAction" app/admin/actions.ts
# Expected: function signature unchanged
# Return type widening from implicit void to { success: true, warning?: string } verified non-breaking via:
grep -nE "completeJobDetailAction" app/ --include='*.tsx' --include='*.ts'
# All callers must NOT destructure or assert non-void return
```

---

## SECTION 8 — Halt criteria (strategic boundaries per V3.9 P11)

| # | Trigger | Action |
|---|---|---|
| 1 | Token regex self-test FAIL (V0.23) | HARD STOP, report failing token, do NOT commit |
| 2 | `completeJobDetailAction` line drift > ±20 lines from L1201 | HARD STOP, re-grep, update C1 sub-SPEC line refs |
| 3 | `@/lib/feedback-token` import path conflict (multiple modules export `generateFeedbackToken`) | HARD STOP, investigate file-system collision |
| 4 | TSC error after insert | HARD STOP, do NOT auto-fix; report TSC output verbatim |
| 5 | Build fail beyond 2 inherited PayrollClient warnings | HARD STOP, capture full output |
| 6 | Pattern A2-1 byte-diff non-empty (other than documented transforms) | HARD STOP, report diff |
| 7 | Caller of `completeJobDetailAction` destructures return value | HARD STOP, V3 SPEC return widening would break caller; escalate to orchestrator for decision |

---

## SECTION 9 — Ship cycle (P9.3 verbatim)

1. **Backup branch:** `backup/pre-c1-token-gen-pre-{TIMESTAMP}` (orchestrator creates)
2. **Worktree:** `.claude/worktrees/c1-token-gen` on `feature/feedback-batch-c1-token-gen`
3. **Implementor:** apply Section 5 task breakdown; commit when Step 5.4 self-tests all PASS
4. **Reviewer (READ-ONLY):** Section 7 verification shield + Section 8 halt criteria
5. **Merge to main:** sequential, single branch
6. **Vercel preview deploy + smoke (1 production-relevant smoke: complete a real test booking, verify `feedback_link_token` populated)**
7. **Alias swap:** `agent.myanants.com` → new preview
8. **Production smoke:** verify `agent.myanants.com/r/{NEW_TOKEN}` resolves form (not 404 or InvalidToken state) — this validates Contract G end-to-end
9. **Post-ship:** retain backup branch 7 days; proceed to C2 only after C1 production smoke clean

**Estimated total cycle:** 45-60 min orchestrator engagement.

---

## SECTION 10 — Out-of-scope (explicit)

- Issue #2 `?? []` fix at `submitOpsFeedbackAction` L2231 → C2 scope
- `getRecentFeedbackByWorkerAction` new helper → C3 scope
- `app/admin/bookings/[id]/page.tsx` consumption of token → C2 scope
- `app/admin/workers/[id]/page.tsx` rating display → C3 scope
- All Apr 20 P0.4 system code (untouched) — `feedback` table, `worker_feedback` table, `renderSurveySMS`, `app/review/[order]/`, `app/admin/feedback/`

---

## DOCUMENT END — C-SPEC-TOKEN-GEN

**V3.9 P9.3 sequential per-task ship — C1 of 3.**
Ship C1 to production before C2 begins. Backup branch retained 7 days.
