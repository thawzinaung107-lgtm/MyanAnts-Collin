# C-SPEC-WORKER-PAGE — Sub-Batch C3 / Task 8.12

**Batch:** C (sub-spec 3 of 3)
**Task:** 8.12 — Worker Detail Page Update (rating display + recent V3 feedback)
**Doctrine:** V3.9 P9.3 sequential per-task ship (NOT Topology Z parallel)
**Status:** Drafted Apr 28 2026, awaiting C2 ship completion + Implementor dispatch
**Risk Tier:** LOW (read-only display, no production booking flow touched)
**Estimated cycle:** ~30-40 min Implementor + Reviewer + ship
**Depends on:** C2 ship complete (no hard dependency, but P9.3 mandates sequential)

---

## SECTION 1 — Reading Order (mandatory pre-flight)

1. `.spec/current/feedback-system/PROTECTIONS.md` (V3.9 — focus P1.4a "ANY OTHER", P1.8 V3.3 EXPANDED, P11.8)
2. `.spec/current/feedback-system/SPEC.md` (focus L1536-1571 Task 8.12)
3. `.spec/current/feedback-system/A1-HANDOFF.md` (Batch A — `workers.avg_rating` trigger §5.1.4 shipped)
4. `.spec/current/feedback-system/A2-HANDOFF.md` (Issue #5 dual-system context — `worker_feedback` vs `order_feedback`)
5. `.spec/current/feedback-system/C-SPEC-BOOKING-DETAIL.md` (C2 ship — for P9.3 ordering awareness)
6. **This file (C-SPEC-WORKER-PAGE.md) LAST**

Where conflicts exist: this file > PROTECTIONS V3.9 > V3 SPEC.

---

## SECTION 2 — Scope (2 files, 2 changes)

### Files modified
- `app/admin/actions.ts` (1 NEW server action appended at end of file)
- `app/admin/workers/[id]/page.tsx` (additive: fetch + pass `recentOrderFeedback` rows to client) + `WorkerDetailClient.tsx` (additive: NEW Customer Feedback section + total_feedback_count display)

### Changes summary

| # | File | Change | Spec |
|---|---|---|---|
| 1 | `app/admin/actions.ts` | APPEND `getRecentFeedbackByWorkerAction` at end of file (after L2247) | V3 SPEC L1559 + P1.8 V3.3 EXPANDED |
| 2 | `app/admin/workers/[id]/page.tsx` | ADD fetch via `getRecentFeedbackByWorkerAction`, pass `recentOrderFeedback` prop to `WorkerDetailClient` | V3 SPEC L1559-1570 |
| 3 | `app/admin/workers/[id]/WorkerDetailClient.tsx` | ADD `total_feedback_count` to existing Avg Rating StatCard sub-text + ADD NEW "Customer Feedback (V3)" section displaying `recentOrderFeedback` rows | V3 SPEC L1545-1570 |

### Architecture decision: dual-system coexistence
`WorkerDetailClient.tsx` already displays:
- L264 "Avg Rating" StatCard (uses `workerState?.avg_rating` — A1-shipped trigger maintains)
- L298-324 "Recent Feedback" section reading `feedbackRows` from `worker_feedback` table (Apr 20 P0.4 system)

C3 ADDS a parallel section "Customer Feedback (V3)" reading from `order_feedback` table. Both sections coexist per Issue #5 dual-system pattern. NO consolidation in C3 scope.

### NOT in scope (P1.8 PRESERVE)
- All existing worker profile sections (basic info, hours, payroll, complaints, leave, performance, recent bookings)
- Existing `feedbackRows` fetch from `worker_feedback` table (Apr 20 P0.4 — UNTOUCHED)
- Existing "Recent Feedback" UI table (Apr 20 P0.4 — UNTOUCHED)
- Existing Avg Rating StatCard derivation (only sub-text expanded with feedback count)
- Any other server action in `actions.ts` (P1.4a "ANY OTHER")

---

## SECTION 3 — V3 SPEC verbatim source mapping

### Task 8.12 source: V3 SPEC L1536-1571

**New server action (append to `actions.ts`):**

V3 SPEC L1559 says "separate query getRecentFeedbackByWorkerAction needed" but does not provide implementation. Implementation derived from V3 SPEC patterns + A2-shipped `getFeedbackForBookingAction` shape:

```typescript
/**
 * Get recent V3 SPEC feedback for a worker (last 10 entries)
 * Reads from order_feedback table (V3 SPEC system, NOT worker_feedback Apr 20 P0.4)
 */
export async function getRecentFeedbackByWorkerAction(workerId: string) {
  const supabase = supabaseAdmin
  const { data, error } = await supabase
    .from('order_feedback')
    .select('id, booking_id, rating, comment, source, submitted_at, booking:bookings(booking_number)')
    .eq('worker_id', workerId)
    .order('submitted_at', { ascending: false })
    .limit(10)
  
  if (error) return { success: false, error: error.message, data: [] }
  return { success: true, data: data ?? [] }
}
```

**page.tsx fetch + prop pass (V3 SPEC L1545 + L1559-1570 derived):**

```typescript
// At top of file, ADD import
import { getRecentFeedbackByWorkerAction } from '../../actions'

// Inside WorkerDetailPage, AFTER existing fetches, ADD:
const recentOrderFeedbackResult = await getRecentFeedbackByWorkerAction(workerId)
const recentOrderFeedback = recentOrderFeedbackResult.success ? recentOrderFeedbackResult.data : []

// In JSX prop pass, ADD:
recentOrderFeedback={recentOrderFeedback}
```

**WorkerDetailClient.tsx additions (V3 SPEC L1545-1570 verbatim, with HTML/JSX adaptation to existing styling):**

Sub-text update on existing Avg Rating StatCard (L264):

```tsx
<StatCard 
  label="Avg Rating" 
  value={<StarRating value={avgRating} />} 
  sub={`${workerState?.total_feedback_count ?? 0} feedback`} 
/>
```

NEW "Customer Feedback (V3)" section, INSERTED BEFORE existing "Recent Feedback" section (L298 area), AFTER the no-show/complaint badge block (L283-296):

```tsx
{recentOrderFeedback?.length > 0 && (
  <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
    <div className="px-5 py-3 border-b border-zinc-100 text-sm font-semibold text-zinc-700">
      Customer Feedback (V3)
    </div>
    <div className="divide-y divide-zinc-100">
      {recentOrderFeedback.map((f: any) => (
        <div key={f.id} className="px-5 py-3">
          <div className="flex items-center gap-2 text-amber-500 text-sm">
            {'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}
          </div>
          {f.comment && <p className="text-sm text-zinc-700 mt-1">{f.comment}</p>}
          <div className="text-xs text-zinc-400 mt-2 flex items-center gap-2">
            <Link href={`/admin/bookings/${f.booking_id}`} className="text-blue-600 hover:underline">
              {f.booking?.booking_number ?? f.booking_id?.slice(0, 8)}
            </Link>
            <span>·</span>
            <span>{f.source === 'self_service' ? 'Customer survey' : 'Ops phone call'}</span>
            <span>·</span>
            <span>{f.submitted_at ? new Date(f.submitted_at).toLocaleString() : '—'}</span>
          </div>
        </div>
      ))}
    </div>
  </div>
)}
```

Reviewer note: V3 SPEC L1559-1570 provides a simpler render template using `border-b py-3`. C3 adapts to match the existing card styling pattern (`bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden`) used by neighboring sections — this is consistent UI craft, NOT a SPEC deviation. Pattern A2-1 byte-perfect does NOT apply to V3 SPEC's TSX skeleton at L1559-1570 (it's a sketch, not a verbatim block).

---

## SECTION 4 — PRESERVE (V3.9 P1.8 + P1.4a)

### App `actions.ts` (P1.4a "ANY OTHER" + P1.8 V3.3 EXPANDED)

**MUST NOT touch:**
- `completeJobDetailAction` (modified by C1)
- `getFeedbackForBookingAction` (A2-shipped Task 8.5)
- `markSurveySmsSentAction` (A2-shipped Task 8.5)
- `submitOpsFeedbackAction` (A2-shipped Task 8.5; modified by C2 Issue #2)
- All other server actions in this file
- File-level imports (only ADD new if needed — verify `supabaseAdmin` import already present from prior actions, no new import needed)

**ONLY ADD:**
- `getRecentFeedbackByWorkerAction` as NEW exported function APPENDED at end of file (after current last line L2247)

### App `workers/[id]/page.tsx` (current 65 lines)

**MUST NOT touch:**
- `dynamic = 'force-dynamic'` declaration (L1)
- Existing `supabaseRead` import + usage
- Existing `worker` fetch (L12-16) — NOTE: uses `select('*')` so `avg_rating` and `total_feedback_count` already projected, no schema change needed
- Existing `feedbackRows` fetch from `worker_feedback` (L18-23) — Apr 20 P0.4 system, UNTOUCHED
- Existing `shiftRows`, `complaintRows`, `recentBookingRows` fetches
- Existing `recentBookings` derivation (L45-51)
- Existing `openComplaints` derivation (L53)
- Existing JSX prop pass to `WorkerDetailClient` (L55-64)

**ONLY ADD:**
- 1 NEW import: `import { getRecentFeedbackByWorkerAction } from '../../actions'` (or matching relative path; verify when reading file)
- 1 NEW fetch via `getRecentFeedbackByWorkerAction(workerId)` AFTER existing fetches
- 1 NEW prop `recentOrderFeedback={recentOrderFeedback}` in `<WorkerDetailClient ...>`

### App `workers/[id]/WorkerDetailClient.tsx` (current 467 lines)

**MUST NOT touch:**
- Component imports (only ADD if Link not yet imported — verify)
- All existing state declarations
- Header section (L228-260): name, status badge, tier, edit/complaint buttons
- Existing 4 StatCards (L262-276) — only EDIT the `sub=` prop on Avg Rating StatCard (L264)
- Payment row (L278-281)
- No-show / complaint badge block (L283-296)
- Existing "Recent Feedback" section (L298-324) reading `feedbackRows` from `worker_feedback` (Apr 20 P0.4 — UNTOUCHED)
- Shift History section (L326+)
- All other sections below
- Component prop type definition — only ADD `recentOrderFeedback` to prop interface

**ONLY ADD:**
- `recentOrderFeedback: any[]` to component prop type (additive)
- Avg Rating StatCard sub-text expanded to include `total_feedback_count` (1-line edit on existing JSX)
- NEW "Customer Feedback (V3)" section AFTER no-show/complaint badge block, BEFORE existing "Recent Feedback" Apr 20 P0.4 section
- `Link` import if not already present (likely already imported from L233 usage — verify)

---

## SECTION 5 — Task breakdown

### Step 5.1 — Verify current state

```bash
# Confirm file lengths
wc -l app/admin/actions.ts app/admin/workers/\[id\]/page.tsx app/admin/workers/\[id\]/WorkerDetailClient.tsx
# Expected (post-C2 ship): actions.ts ~2247-2249 (C2 1-line edit at L2231 doesn't change line count), page.tsx 65, WorkerDetailClient.tsx 467

# Confirm `getRecentFeedbackByWorkerAction` not yet present
grep -n "getRecentFeedbackByWorkerAction" app/admin/actions.ts app/admin/workers/\[id\]/page.tsx
# Expected: empty
```

### Step 5.2 — Append `getRecentFeedbackByWorkerAction` to `actions.ts`

Locate end of file. Append the function from Section 3 verbatim. Reviewer verifies:
- Function is exported
- Uses `supabaseAdmin`
- Filter: `.eq('worker_id', workerId)`
- Select projection: `id, booking_id, rating, comment, source, submitted_at, booking:bookings(booking_number)` (NO sensitive fields like customer_phone, ip_address, user_agent — RLS hygiene)
- Order: `submitted_at` desc, limit 10
- Returns `{ success: true, data: [] } | { success: false, error: string, data: [] }`

### Step 5.3 — Modify `page.tsx`

ADD import:
```typescript
import { getRecentFeedbackByWorkerAction } from '../../actions'
```

ADD fetch after existing `recentBookingRows` fetch (~L43):
```typescript
const recentOrderFeedbackResult = await getRecentFeedbackByWorkerAction(workerId)
const recentOrderFeedback = recentOrderFeedbackResult.success ? recentOrderFeedbackResult.data : []
```

ADD prop in JSX (~L62):
```typescript
recentOrderFeedback={recentOrderFeedback}
```

### Step 5.4 — Modify `WorkerDetailClient.tsx`

EDIT Avg Rating StatCard sub-text at L264:

OLD: `<StatCard label="Avg Rating" value={<StarRating value={avgRating} />} sub="Worker feedback" />`
NEW: `<StatCard label="Avg Rating" value={<StarRating value={avgRating} />} sub={\`${workerState?.total_feedback_count ?? 0} feedback\`} />`

ADD prop type:
- Locate prop interface (around L207). ADD: `recentOrderFeedback: any[]`
- Locate component destructure (around L198-199). ADD: `recentOrderFeedback,`

ADD NEW "Customer Feedback (V3)" section. Location: AFTER no-show/complaint badge block (L283-296), BEFORE existing "Recent Feedback" L298. Use Section 3 JSX verbatim.

### Step 5.5 — Self-test

```bash
# TypeScript pass
npx tsc --noEmit 2>&1 | tail -10
echo "TSC_EXIT=$?"

# Build pass (full)
rm -rf .next && npx next build 2>&1 | tail -25
echo "BUILD_EXIT=$?"

# Verify additions
grep -nE "getRecentFeedbackByWorkerAction" app/admin/actions.ts app/admin/workers/\[id\]/page.tsx
# Expected: 1 export + 1 import + 1 call site

# Verify Apr 20 P0.4 untouched
grep -nE "worker_feedback|feedbackRows" app/admin/workers/\[id\]/page.tsx
# Expected: existing fetch + prop pass preserved

# Verify dual-system distinction
grep -nE "Customer Feedback \(V3\)|Recent Feedback" app/admin/workers/\[id\]/WorkerDetailClient.tsx
# Expected: BOTH headings present
```

All must pass before commit.

---

## SECTION 6 — Cross-SPEC contracts

### Contract H — Workers projection trigger maintains (A1 ship → C3)

| Direction | Owner | Requirement |
|---|---|---|
| Trigger | A1-shipped `trg_update_worker_rating` (V3 SPEC §5.1.4) on `order_feedback` INSERT | Updates `workers.avg_rating` + `workers.total_feedback_count` |
| Reader | C3 reads via `select('*')` already in page.tsx (no schema change needed) | Displays in Avg Rating StatCard + sub-text |

**Self-verification:** After C3 ships, complete a real test booking → submit feedback via `/r/{token}` → verify `workers.avg_rating` and `workers.total_feedback_count` update on worker detail page.

### Contract J — order_feedback projection (A1 schema → C3 read)

C3's `getRecentFeedbackByWorkerAction` projects: `id, booking_id, rating, comment, source, submitted_at, booking:bookings(booking_number)`. All columns shipped in A1 migration. Reviewer verifies via `grep` on `types/database.ts` post-migration (V0.19).

**Sensitive fields excluded from projection:** `customer_phone`, `ip_address`, `user_agent` — these are NOT exposed to the worker page client per RLS hygiene (Apr 27 A2 Issue #1 RLS column whitelist pattern carried forward).

---

## SECTION 7 — Verification shield (V3.7 P4.4 ACTIVE items)

### Reviewer checklist (5 ACTIVE items)

| # | Check | Pass criterion |
|---|---|---|
| 1 (Scope) | `git diff main --name-only` | exactly 3 files: `app/admin/actions.ts` + `app/admin/workers/[id]/page.tsx` + `app/admin/workers/[id]/WorkerDetailClient.tsx` |
| 2 (Deletions) | `git diff main --stat` | 1 deletion expected (Avg Rating StatCard sub-text replaced); no other deletions |
| 10 (TSC) | `npx tsc --noEmit` | exit 0 |
| 11 (Build) | `npx next build` | exit 0; tolerance: 2 inherited PayrollClient warnings only |
| 13 (No new console.error/warn) | `git diff main \| grep "^+" \| grep -E "console\\.(error\|warn)\\("` | EMPTY |

### Read-only safety

| Check | Verification |
|---|---|
| Worker fetch unchanged | `git diff main -- app/admin/workers/\[id\]/page.tsx` shows fetch L12-16 untouched |
| `worker_feedback` fetch unchanged | L18-23 Apr 20 P0.4 fetch untouched |
| Existing "Recent Feedback" UI unchanged | WorkerDetailClient L298-324 untouched |
| All other StatCards unchanged | L263 (Total Shifts), L265 (Total Earnings), L266-275 (Streak) untouched; only L264 sub-text edit |
| Header unchanged | L228-260 untouched |

### Dual-system distinction

```bash
# Confirm BOTH systems present after C3 ship
grep -nE "Customer Feedback \(V3\)|Recent Feedback" app/admin/workers/\[id\]/WorkerDetailClient.tsx
# Expected: 2 distinct heading lines, no merge

grep -nE "from\s*\(\s*['\"]order_feedback['\"]|from\s*\(\s*['\"]worker_feedback['\"]" app/admin/actions.ts app/admin/workers/\[id\]/page.tsx
# Expected: order_feedback in actions.ts (new); worker_feedback in page.tsx (preserved)
```

---

## SECTION 8 — Halt criteria (strategic boundaries per V3.9 P11)

| # | Trigger | Action |
|---|---|---|
| 1 | Rating field name conflict (`avg_rating` or `total_feedback_count` not on `workers` schema) | HARD STOP, V0.4 violation, escalate (A1 trigger should have shipped these columns) |
| 2 | RLS issue on `order_feedback` projection (workers detail uses `supabaseRead`/anon — server action uses `supabaseAdmin`) | HARD STOP, verify server action uses `supabaseAdmin` (it does per Section 3 implementation) |
| 3 | `worker_feedback` (Apr 20 P0.4) accidentally touched | HARD STOP, revert |
| 4 | Existing Avg Rating StatCard derivation accidentally modified (only sub-text should change) | HARD STOP, revert L264 to additive sub-text edit only |
| 5 | TSC error after edit | HARD STOP, do NOT auto-fix; report TSC output verbatim |
| 6 | Build fail beyond 2 inherited PayrollClient warnings | HARD STOP |
| 7 | `getRecentFeedbackByWorkerAction` projection includes sensitive field (customer_phone, ip_address, user_agent) | HARD STOP, RLS hygiene breach |
| 8 | Existing "Recent Feedback" Apr 20 P0.4 section accidentally renamed or merged with new V3 section | HARD STOP, revert |

---

## SECTION 9 — Ship cycle (P9.3 verbatim)

1. **Backup branch:** `backup/pre-c3-worker-page-pre-{TIMESTAMP}` (orchestrator creates AFTER C2 production smoke clean)
2. **Worktree:** `.claude/worktrees/c3-worker-page` on `feature/feedback-batch-c3-worker-page`
3. **Implementor:** apply Section 5 task breakdown; commit when Step 5.5 self-tests all PASS
4. **Reviewer (READ-ONLY):** Section 7 verification shield + Section 8 halt criteria
5. **Merge to main:** sequential, single branch
6. **Vercel preview deploy + smoke:**
   - Test 1: `/admin/workers/{worker_with_feedback}` shows updated Avg Rating sub-text with feedback count
   - Test 2: Same page shows NEW "Customer Feedback (V3)" section if worker has order_feedback rows
   - Test 3: Same page still shows existing "Recent Feedback" Apr 20 P0.4 section (regression)
   - Test 4: `/admin/workers/{worker_NO_feedback}` does NOT show V3 section (conditional render works)
7. **Alias swap:** `agent.myanants.com` → new preview
8. **Production smoke:** verify above 4 tests on production alias
9. **Post-ship:** retain backup branch 7 days; Sub-Batch C complete

**Estimated total cycle:** 30-40 min orchestrator engagement.

---

## SECTION 10 — Out-of-scope (explicit)

- Token generation in `completeJobDetailAction` → C1 scope
- Booking detail page Survey SMS section → C2 scope
- Issue #2 `?? []` fix at `submitOpsFeedbackAction` L2231 → C2 scope (already shipped before C3)
- Apr 20 P0.4 `worker_feedback` table consolidation with `order_feedback` → future post-launch ticket
- Apr 20 P0.4 "Recent Feedback" UI section consolidation with new V3 "Customer Feedback (V3)" section → future post-launch ticket
- All other workers/[id] page sections (header, StatCards 3 of 4, Payment, no-show badge, Shift History) — UNTOUCHED

---

## DOCUMENT END — C-SPEC-WORKER-PAGE

**V3.9 P9.3 sequential per-task ship — C3 of 3 (final).**
Ship C3 to production AFTER C2 production smoke clean. Backup branch retained 7 days.
After C3 production smoke clean: Sub-Batch C complete; consider V3.10 patch with P9.3 doctrine refinement (Topology Z scope: independent-file-only, NOT shared-file).
