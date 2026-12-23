# MyanAnts Customer Feedback System — V3.10 PROTECTIONS Patch

**Version:** V3.10 (supersedes V3.9)
**Date:** April 28, 2026
**Status:** Mandatory pre-flight for V3 SPEC execution
**Reads with:** `SPEC.md` (V3, unchanged)
**Workflow:** 3-batch incremental ship (see Section P9)
**Audit history:**
- V3.2 → Codex 3-tab audit: 9 FAIL + 3 WARN
- V3.3 → Codex 3-tab audit: 4 FAIL + 1 WARN
- V3.4 → Codex 3-tab audit: 4 FAIL + 4 WARN
- V3.5 → Codex 3-tab audit: 2 FAIL + 3 WARN
- V3.6 → Codex 3-tab audit: 27 PASS + 1 FAIL + 1 WARN (Tab 1 + Tab 2 fully clean)
- V3.7 → fixes 2 V3.6 UAT documentation items (V3 1680 non-existent token + V3 1704 booking cancelled after token)
- V3.8 → P11 workflow doctrine added Apr 27 2026 (cross-batch drafting + ship discipline; supersedes A1 per-section halt pattern; documentation-only patch, no code/production impact)
- V3.9 → P11.8 add Apr 28 2026 (Multi-SPEC Topology Z empirical validation; .env.local worktree pattern; vercel alias ls post-deploy verification; stub-removal merge gate --theirs resolution; documentation-only patch, no code/production impact)
- V3.10 → P11.10-P11.15 add Apr 28 2026 (Sub-Batch C afternoon ship lessons: full file scan + dual-surface inventory mandate; content-anchored PRESERVE verify; type-extension authorization for upstream-shipped fields; Edit tool trailing-whitespace caveat; smoke test instruction precision; production UI copy empirical capture; documentation-only patch, no code/production impact)

**Stop criteria locked (Apr 26 2026):** 0 FAIL, ≤2 WARN, ≥27 PASS (out of 29). V3.7 round targets this threshold. If V3.8 still has new FAILs from different categories — practical loop hit. Ship with documented residuals.

---

## SUBAGENT READING ORDER

1. Read this file (`SPEC-V3.7-PROTECTIONS.md`) FIRST
2. Read `SPEC.md` (V3 main spec) SECOND
3. Where conflicts exist → **PROTECTIONS file takes precedence**
4. Identify which batch is being executed (P9)
5. Execute Section P0 (pre-flight) BEFORE running any V3 commands
6. Execute V3 Section 0 verifications, applying P2 STOP rules on failures
7. Apply P1 PRESERVE clauses ONLY for tasks in current batch
8. Apply P3 migration protocol if migration is in current batch
9. Apply P4 reviewer mandate before any commit (P4.4 activation matrix per batch)
10. Apply P5 deploy approval pauses
11. Stop after batch completion. New chat for next batch (P9.5 handoff template).

---

## SECTION P0 — PATH A PRE-FLIGHT (MANDATORY)

Subagent MUST execute these BEFORE any V3 verification, migration, or code generation.

### P0.1 Repo State Check

```bash
cd ~/Documents/myanants-agent
git status                              # MUST be clean
git branch --show-current               # MUST output "main"
git pull origin main --ff-only          # MUST succeed
git log --oneline -3                    # latest commit visible
```

**STOP if:** any check fails. Report to Collin.

### P0.2 Backup Branch (Auto-Create)

```bash
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BATCH_NAME="batch-a"   # Replace per current batch
BACKUP_BRANCH="backup/feedback-${BATCH_NAME}-pre-${TIMESTAMP}"
git checkout -b "${BACKUP_BRANCH}"
git push -u origin "${BACKUP_BRANCH}"
git checkout main
echo "Backup branch: ${BACKUP_BRANCH}"
```

**Recovery contract:** If V3 execution corrupts existing files, recovery = `git reset --hard origin/${BACKUP_BRANCH}` from main.

### P0.3 Working Branch

```bash
git checkout -b "feature/feedback-${BATCH_NAME}"
```

All work happens on this branch. Do NOT commit directly to main.

### P0.4 Production Traffic Safety Check

Before any modification to production-bound files:

```bash
echo "PRE-FLIGHT QUESTION:"
echo "Is real MyanAnts Facebook Page connected to Messenger webhook now,"
echo "or is the test page still in use?"
```

**STOP if:** Real page connected AND Batch C tasks (8.4, 8.11) are in current scope.
**Proceed if:** Test page only OR current batch is A/B.

---

## SECTION P1 — PER-TASK PRESERVE CLAUSES

### P1.1 Task 8.1 — Migration File (NEW file)

**File created:** `supabase/migrations/20260420_feedback_system.sql`

**MUST NOT touch:**
- Any existing migration file in `supabase/migrations/` folder
- Any file outside `supabase/migrations/`

**ONLY ADD:** This single new migration file with content from V3 Section 5.1.

### P1.2 Task 8.2 — Token Utility (NEW file)

**File created:** `lib/feedback-token.ts`. No PRESERVE concerns (new file).

**⚠️ V3.6 V3 SPEC OVERRIDE — Token Generator Output Format (Codex V3.5 Tab 2 FAIL Sub-item 1):**

V3 SPEC line 733 has a self-inconsistency bug: `generateFeedbackToken()` outputs lowercase hex, but `isValidTokenFormat()` validator at V3 line 745 only accepts uppercase. **Subagent MUST modify V3 Task 8.2 code template** when creating `lib/feedback-token.ts`:

```typescript
// V3 line 733 ORIGINAL (BROKEN):
//   const suffix = randomBytes(3).toString('hex')
// V3.6 OVERRIDE (Collin Apr 26 2026 decision — uppercase to match validator):
const suffix = randomBytes(3).toString('hex').toUpperCase()
```

After Task 8.2 ship, V0.23 self-test (P2.1) MUST pass — 20/20 generated tokens accepted by validator. Block ship if any fails.

### P1.3 Task 8.3 — SMS Template Renderer (`lib/sms-templates.ts`)

**MUST NOT touch:**
- `renderWorkerSMS()` function (existing C2.3)
- `renderCustomerSMS()` function (existing C2.3)
- Any constants exported from this file
- Any helper functions used by W/C SMS renderers

**ONLY ADD:**
- New exported function `renderSurveySMS()` per V3 Section 1.3 + Task 8.3
- Required imports (additive only)

### P1.4 Task 8.4 + 8.5 COMBINED — `app/admin/actions.ts`

**Critical:** Both modify the same file. Sequential execution mandatory (P8.2). Re-view file after each commit.

**⚠️ V3.6 CROSS-TASK NOTE:** This file is also modified later by Task 8.12 (`getRecentFeedbackByWorkerAction`) in Batch C — see P1.8 and P8.2 ordering table. P1.4a/P1.4b clauses below are scoped to Tasks 8.4 + 8.5 only. When Task 8.12 adds its helper, both P1.4a protected functions AND P1.4b new exports MUST remain unchanged per P1.8.

#### P1.4a Task 8.4 PRESERVE

**MUST NOT touch — protected server actions:**
- `cancelBookingDetailAction`
- `assignWorkerDetailAction`
- `confirmPaymentAction`
- `acceptWorkerAssignmentAction`
- `rejectWorkerAssignmentAction`
- `startJobAction`
- `getBookingByIdAction`
- `getActiveWorkersAction`
- Any other server action in this file

**MUST NOT touch — internal logic of `completeJobDetailAction`:**
- Package session deduct logic
- Status update to `'completed'`
- Any RPC calls
- Any `logRequestEvent` calls
- Any `revalidatePath` calls
- Existing error handling
- Function signature `completeJobDetailAction(bookingId: string)`
- Return type contract

**ONLY ADD inside `completeJobDetailAction`:**
- Token generation step AFTER existing completion logic completes
- Per V3 Task 8.4 code template

**ONLY ADD at file top:**
- `import { generateFeedbackToken } from '@/lib/feedback-token'`

#### P1.4b Task 8.5 PRESERVE

**MUST NOT touch:**
- Anything modified or preserved in Task 8.4
- Any other existing function in the file

**ONLY ADD as NEW exported functions at end of file:**
- `getFeedbackForBookingAction`
- `markSurveySmsSentAction`
- `submitOpsFeedbackAction`

### P1.5 Task 8.6 — `middleware.ts`

**MUST NOT touch:**
- Existing `/admin` auth check logic
- Existing `publicPaths` array entries
- Existing matcher config
- Any other route handling

**ONLY ADD:**
- Per V0.6 verification result:
  - **If publicPaths array exists:** ADD `/r/*` and `/api/feedback` to array
  - **If different pattern:** ADD early-return at TOP of `middleware()` function

### P1.6 Task 8.7-8.10 — NEW files

Files: `app/r/[token]/page.tsx`, `app/r/[token]/FeedbackForm.tsx`, `app/r/[token]/StatePages.tsx`, `app/api/feedback/route.ts`. No PRESERVE concerns.

### P1.7 Task 8.11 — `app/admin/bookings/[id]/page.tsx` (HIGHEST RISK)

**Apr 22 incident pattern applies.** Subagent MUST view full file before editing AND after each str_replace.

**MUST NOT touch — ALL existing UI sections:**

1. Booking info card (top): booking_number, status badge, service_date, shift, total_price
2. Customer info card: name, phone, address
3. Fee breakdown card: base price, addons, total
4. Worker SMS section (C2.3): Copy Worker SMS button + modal
5. Customer SMS section (C2.3): Copy Customer SMS button + modal
6. SMS Templates section (C2.3): preview templates
7. Cancel Booking button + confirm dialog
8. Status-gated action buttons: Assign Worker, Accept, Reject, Start Job, Complete Job
9. Status badge color coding logic
10. Breadcrumb / back navigation (if exists)
11. `generateMetadata()` function (if exists)

**MUST NOT touch — existing logic:**
- Existing `loadData()` fetches (only ADD new `getFeedbackForBookingAction` call)
- Existing `useState` declarations (only ADD new ones)
- Existing `useEffect` blocks
- Existing event handlers
- Existing imports (only ADD new ones)

**ONLY ADD:**
- New imports at top (additive)
- New state declarations: `feedback`, `showSurveyModal`
- New fetch inside `loadData()` (additive)
- "Survey SMS" section AFTER existing SMS Templates section (conditional)
- "Customer Feedback" display section AFTER Survey SMS section (conditional)
- "Awaiting Feedback" indicator if applicable
- `<SmsConfirmModal>` for survey (reuse existing C2.3 pattern)

### P1.8 Task 8.12 — `app/admin/workers/[id]/page.tsx` + `app/admin/actions.ts` (V3.3 EXPANDED)

**For `app/admin/workers/[id]/page.tsx`:**

**MUST NOT touch — ALL existing worker profile sections:**
- Basic info: name, phone, township, employment_type, tier
- Hours worked / shifts section
- Payroll / earnings section
- Worker complaints / fines log
- Leave log section (if exists)
- Performance metrics
- Existing data fetches

**ONLY ADD:**
- `avg_rating` + `total_feedback_count` display in profile header (do NOT remove or rearrange existing header content)
- New "Recent Feedback" section at bottom (last 10 entries)

**For `app/admin/actions.ts` (V3.3 NEW PRESERVE — Codex Gap 2):**

Task 8.12 also adds `getRecentFeedbackByWorkerAction` to `actions.ts`. This is a third modification to the same file (after Task 8.4 + 8.5).

**MUST NOT touch when adding `getRecentFeedbackByWorkerAction`:**
- `completeJobDetailAction` (modified by Task 8.4)
- `getFeedbackForBookingAction` (added by Task 8.5)
- `markSurveySmsSentAction` (added by Task 8.5)
- `submitOpsFeedbackAction` (added by Task 8.5)
- All other existing server actions listed in P1.4a
- File-level imports (only ADD new if needed)

**ONLY ADD:**
- `getRecentFeedbackByWorkerAction` as new exported function at end of file

---

## SECTION P2 — DECISION FORKS STOP RULES (V3.3 EXPANDED)

V3.3 expands V0.2 fields and adds V0.13-V0.16 (Codex Gaps 3a-3e).

### P2.1 V0.x Verification Stop Conditions

| # | Verification | If Match Expected | If Different — Action |
|---|--------------|-------------------|----------------------|
| V0.1 | `completeJobDetailAction` line 683 | CONTINUE — use this name | Multiple found: pick the one imported in `app/admin/bookings/[id]/page.tsx`. If still ambiguous: STOP, report. |
| **V0.2** (EXPANDED) | All 4 fields exist in `types/database.ts`: `booking_number`, `service_date`, `shift`, `customer_phone` | CONTINUE | If `booking_number` missing: HARD STOP. If `service_date` missing or renamed: STOP, ask Collin for current field name; map all V3 references to that name before proceeding. If `shift` missing or renamed: same handling. If `customer_phone` missing: STOP, check `customers.phone` join pattern (V0.11) before proceeding. Update SMS template references accordingly. |
| **V0.3** | `booking_assignments.is_lead` column exists | CONTINUE | **Column missing: HARD STOP. Migration prerequisite needed. Report. Do NOT add column — separate spec.** |
| V0.4 (`avg_rating`) | `workers.avg_rating` column exists | SKIP that ALTER in 5.1.3 | Column missing: INCLUDE full ALTER as written |
| V0.4 (`total_feedback_count`) | `workers.total_feedback_count` column exists | SKIP that ALTER | Column missing: INCLUDE full ALTER |
| V0.5 | Formula reads `workers.avg_rating` | CONTINUE — trigger feeds correctly | Different column name: UPDATE Section 5.1.4 trigger to ALSO write that column |
| V0.6 | `publicPaths` array exists | ADD `/r/*` + `/api/feedback` to array | Different pattern: ADD early-return at TOP of middleware function |
| **V0.7** | `renderWorkerSMS` + `renderCustomerSMS` exist | APPEND `renderSurveySMS` | **File or functions missing: HARD STOP. C2.3 not shipped. Report.** |
| V0.8 | `SmsConfirmModal.tsx` exists | REUSE in Task 8.11 | Missing: STOP. Same as V0.7. |
| V0.9 | Supabase client helper FILES exist | CONTINUE — proceed to V0.14 export check | Missing: STOP. Repo broken. Report. |
| V0.10 | Migrations folder exists | CONTINUE | Missing: STOP. Report. |
| V0.11 | Customer name/phone source | Use V3 pattern | Different: use whichever pattern actions.ts uses |
| V0.12 | `useToast` imported | No new import needed | ADD `import { useToast } from '@/app/admin/components/ToastProvider'` |
| **V0.13** (NEW — Codex Gap 3b) | `completeJobDetailAction(bookingId: string)` signature + insert-inside-existing-function shape verified via `grep -A 30 "async function completeJobDetailAction" app/admin/actions.ts` | CONTINUE — use V3 Task 8.4 Approach A or B as appropriate | Function shape materially different (multiple params, different return type, externally-driven control flow): HARD STOP. Report exact signature to Collin. |
| **V0.14** (NEW — Codex Gap 3c) | `createServerClient` exported from `@/lib/supabase-auth` AND `supabaseAdmin` exported from `@/lib/supabase`. Verify via `grep -n "export.*createServerClient\|export.*supabaseAdmin" lib/supabase*.ts` | CONTINUE | Either export missing or renamed: HARD STOP. Report exact export names found. Do NOT proceed until Collin confirms mapping. |
| **V0.15** (NEW — Codex Gap 3d) | `SmsConfirmModal` default export + props `{isOpen, smsType, onConfirmSent, onClose}` compatible. Verify via `grep -n "export default\|interface.*Props\|type.*Props" app/admin/bookings/\[id\]/SmsConfirmModal.tsx` | CONTINUE — reuse for Survey | Default export missing or props incompatible: STOP. Report actual props. Collin decides: extend modal vs new component. |
| **V0.16** (NEW — Codex Gap 3e) | `booking_assignments.worker_id` column exists AND nested worker relation pattern (`assignments:booking_assignments(is_lead, worker_id, worker:workers(name))`) works. Verify via `grep -n "worker_id\|worker:workers" types/database.ts app/admin/actions.ts` | CONTINUE | `worker_id` missing: HARD STOP. Migration prereq. Report. Relation shape different (e.g., `worker:workers!inner`): adjust V3 query patterns in Tasks 8.4, 8.5, 8.7, 8.10. Document the adjustment. |
| **V0.17** (NEW — V3.4 Codex Tab 2 Gap) | Booking detail page (`app/admin/bookings/[id]/page.tsx`) has `activeAssignment` variable derived from booking_assignments query. V3 Task 8.11 (lines 1454-1458, 1476, 1490) uses `activeAssignment?.worker?.name` for Survey SMS. Verify via `grep -n "activeAssignment\|assignments\[0\]\|find.*is_lead" app/admin/bookings/\[id\]/page.tsx` | CONTINUE — reuse existing `activeAssignment` pattern in new Survey SMS section | `activeAssignment` not derived OR worker relation shape different: STOP. Report actual derivation pattern. Collin decides: (a) extend existing query to include worker.name, (b) add separate query in new Survey SMS section, (c) different fallback string. Adjust V3 Task 8.11 worker_name source accordingly. |
| **V0.18** (NEW — V3.5 Codex hidden verification) | `showToast(message, variant)` signature compatible with V3 Task 8.11 line 1512 usage. V3 baseline confidence: line 49 says `useToast` + `ToastProvider` exist with `showToast(message, variant)` pattern. Verify via `grep -n "showToast\|export.*useToast\|interface.*Toast" app/admin/components/ToastProvider*` | CONTINUE | Signature different (e.g., `showToast(options)` object pattern, or different variant names): STOP. Report actual signature. Collin decides: adjust V3.5 calls to match. |
| **V0.19** (V3.6 EXPANDED — Codex V3.5 Tab 2 FAIL Sub-item 2) | After Section 5.1 migration applies, generated `types/database.ts` (or equivalent) includes ALL of the following: (a) `bookings` row type has `feedback_link_token`, `feedback_link_sent_at`, `feedback_received_at`; (b) `order_feedback` table type fully present (id, booking_id, worker_id, rating, comment, source, customer_phone, submitted_at, ip_address, user_agent — V3 lines 484-497); (c) `workers` row type has `avg_rating` and `total_feedback_count` (V3 lines 520-521). Verify via `grep -A 5 "feedback_link_token\|feedback_link_sent_at\|feedback_received_at\|order_feedback\|avg_rating\|total_feedback_count" types/database.ts` AFTER migration step in P3 | CONTINUE — proceed to Tasks 8.5, 8.7, 8.10, 8.11, 8.12 type-safe | Any of (a)/(b)/(c) missing: STOP. Report which group fails. Collin runs `supabase gen types typescript` or manually updates types file. Subagent does NOT proceed to type-dependent tasks until ALL three groups present. |
| **V0.20** (NEW — V3.5 Codex hidden verification) | Worker detail page (`app/admin/workers/[id]/page.tsx`) exists with worker fetch that supports projecting `avg_rating` and `total_feedback_count`. Verify via `ls app/admin/workers/\[id\]/page.tsx && grep -n "from.*workers.*select\|workers!inner\|workers (" app/admin/workers/\[id\]/page.tsx` | CONTINUE | Page file missing OR worker fetch shape doesn't allow new column projection: STOP. Report. Collin decides: extend existing query vs add new fetch in Task 8.12. |
| **V0.21** (NEW — V3.5 Codex hidden verification) | `workers.name` column projectable via Supabase query — confirms relation pattern `worker:workers(name)` in V3 Tasks 8.4/8.7/8.10 will return data. Verify via `grep -n "workers (" types/database.ts && grep -n "workers!inner.*name\|worker:workers.*name" app/` | CONTINUE | `workers.name` missing OR projection fails (e.g., RLS blocks anon read on workers): HARD STOP. Report. Collin decides: (a) workers table RLS update, (b) add name to bookings cache column, (c) different projection pattern. |
| **V0.22** (NEW — V3.6 Codex Tab 2 FAIL Sub-item 3) | Booking detail page (`app/admin/bookings/[id]/page.tsx`) existing `loadData()` fetch returns `booking.feedback_link_token`, `booking.feedback_link_sent_at`, `booking.feedback_received_at` to support V3 Task 8.11 conditional render at lines 1469-1491. Verify via `grep -A 20 "async function loadData\|getBookingByIdAction" app/admin/bookings/\[id\]/page.tsx app/admin/actions.ts` to find existing booking select fields. | CONTINUE — existing fetch already returns these fields after Task 8.11 ships | If existing fetch uses explicit field projection (e.g., `select('id, booking_number, status, ...')`) and does NOT include feedback fields: STOP. Report exact select string. Collin decides: (a) extend select to add 3 feedback fields, (b) use `select('*')` if not already, (c) add separate fetch in Task 8.11. Subagent does NOT proceed to Task 8.11 until projection confirmed. |
| **V0.23** (NEW — V3.6 Codex V3.5 Tab 2 FAIL Sub-item 1 — REAL V3 BUG FIX) | Token generator/validator self-consistency. V3 SPEC line 733 generates lowercase hex via `randomBytes(3).toString('hex')`; V3 SPEC line 745 validator regex `/^[A-Z0-9-]+$/` rejects lowercase. **DECISION (Collin Apr 26 2026): Generator output uppercase to match validator.** Subagent MUST modify V3 Task 8.2 implementation: change line 733 to `const suffix = randomBytes(3).toString('hex').toUpperCase()`. Verify after Task 8.2 ship via Node REPL self-test: `node -e "const {generateFeedbackToken, isValidTokenFormat} = require('./lib/feedback-token'); for (let i=0; i<20; i++) { const t = generateFeedbackToken('MA-1234'); if (!isValidTokenFormat(t)) { console.error('FAIL:', t); process.exit(1); } } console.log('PASS: 20/20 tokens valid');` | CONTINUE only if 20/20 self-test pass | Any token fails validator: HARD STOP. Report failing token. This is V3 SPEC inherited bug — generator MUST output uppercase. |

### P2.2 Stop Protocol

When STOP triggered:
1. Subagent outputs exact verification result and which P2.1 row triggered
2. Subagent does NOT proceed to next task
3. Subagent does NOT modify any files
4. Subagent waits for Collin's manual resolution
5. Collin investigates, provides fix or workaround, then explicitly says "continue"
6. Only then subagent proceeds

---

## SECTION P3 — MIGRATION APPLY PROTOCOL

### P3.1 Migration Workflow

**Step 1 — Subagent generates migration file**
- Creates `supabase/migrations/20260420_feedback_system.sql` per V3 Section 5.1
- Adjusts ALTER per V0.4 (P2.1 row)
- Adjusts trigger column name per V0.5 (P2.1 row)

**Step 2 — Subagent outputs migration to Collin**
```
=== MIGRATION READY ===
File: supabase/migrations/20260420_feedback_system.sql

Collin manual steps:
1. Open Supabase Dashboard
2. Go to: Database > SQL Editor > New Query
3. Copy migration file content
4. Paste in SQL Editor
5. Click Run
6. Paste result here

Expected output: 3 row counts, all 0 on first run.

Subagent waits.
```

**Step 3 — Collin pastes Supabase result**

**Step 4 — Subagent verifies success indicators**
- "Success" message present
- 3 row counts visible
- No error messages

**Step 5 — Subagent proceeds OR stops**
- Success: continue
- Error: stop, output error, wait

### P3.2 Migration Rollback Trigger

If post-deploy verification fails (migration-related):
1. Subagent outputs rollback SQL from V3 Section 5.4
2. Collin executes in Supabase
3. Verify rollback success
4. Recovery branch checkout (`git reset --hard origin/${BACKUP_BRANCH}`)

---

## SECTION P4 — REVIEWER MANDATE

### P4.1 Reviewer Invocation

```
@reviewer

Spec: SPEC.md (V3) + SPEC-V3.7-PROTECTIONS.md
Batch: [batch-a / batch-b / batch-c]
Working branch: feature/feedback-[batch-name]
Backup branch: backup/feedback-[batch-name]-pre-{TIMESTAMP}
Tasks completed: [list]

Verify per Section P4.2 checklist below + P4.4 batch activation matrix. 
Block commit if any active item fails.
```

### P4.2 Reviewer Checklist (BLOCKING — 14 items: 1-9 + 9b + 10-13)

**Note:** Item 9b is a sub-item added in V3.3 round to cover Task 8.12's third modification to `actions.ts`. Total checklist contains **14 items** (1-9, 9b, 10-13). The "13-item" label from V3.3 is superseded.

| # | Check | Method (V3.3 EXPANDED) |
|---|-------|--------|
| 1 | Scope | `git diff main --name-only` matches files for current batch only (per P4.4 matrix) |
| 2 | Deletions | `git diff main --stat` shows zero deletions in modified files |
| 3 | PRESERVE — Task 8.3 | (a) `renderWorkerSMS` + `renderCustomerSMS` unchanged in `lib/sms-templates.ts`. (b) **Constants and helper functions exported from this file unchanged.** (c) Only `renderSurveySMS` added. |
| 4 | PRESERVE — Task 8.4 protected functions | All listed protected functions in `actions.ts` (P1.4a) unchanged: cancelBookingDetailAction, assignWorkerDetailAction, confirmPaymentAction, acceptWorkerAssignmentAction, rejectWorkerAssignmentAction, startJobAction, getBookingByIdAction, getActiveWorkersAction, plus any other existing exports. |
| 5 | PRESERVE — Task 8.4 internal | `completeJobDetailAction` original logic intact (package deduct, status update, RPC, logRequestEvent, revalidatePath, error handling). Function signature unchanged. |
| 6 | PRESERVE — Task 8.5 | Only 3 new exports added (getFeedbackForBookingAction, markSurveySmsSentAction, submitOpsFeedbackAction). Existing actions and Task 8.4 changes untouched. |
| 7 | PRESERVE — Task 8.6 | (a) `middleware.ts` `/admin` auth check unchanged. (b) **Existing `publicPaths` array entries unchanged.** (c) **Matcher config unchanged.** (d) **Other route handling unchanged.** (e) Only addition is `/r/*` + `/api/feedback` per V0.6 fork. |
| 8 | PRESERVE — Task 8.11 | (a) All 11 listed UI sections still rendered (booking info, customer info, fee breakdown, Worker SMS, Customer SMS, SMS Templates, Cancel, status-gated buttons, status badge, breadcrumb, generateMetadata). (b) **Existing `loadData()` fetches preserved (only new fetch added).** (c) **Existing `useState` declarations preserved (only new ones added).** (d) **Existing `useEffect` blocks preserved.** (e) **Existing event handlers preserved.** (f) **Existing imports preserved (only new ones added).** |
| 9 | PRESERVE — Task 8.12 worker page | (a) All listed worker sections still rendered (basic info, hours, payroll, complaints, leave log, performance metrics). (b) **Existing data fetches preserved.** (c) `avg_rating` + recent feedback added without removing/rearranging existing header content. |
| 9b | **(NEW) PRESERVE — Task 8.12 actions.ts append** | Only `getRecentFeedbackByWorkerAction` added to `actions.ts`. Tasks 8.4 + 8.5 functions and all P1.4a protected functions still unchanged. |
| 10 | TypeScript | `npx tsc --noEmit` exits 0 |
| 11 | Build | `rm -rf .next && npx next build` exits 0 |
| 12 | Migration applied | `information_schema` query confirms columns + table exist |
| 13 | No `console.error` in NEW code paths | Grep `console.error` in `git diff main` changed lines |

### P4.3 Reviewer Failure Protocol

1. Reviewer outputs failure with file/line evidence
2. Subagent fixes violation
3. Subagent re-invokes reviewer
4. Loop until ALL active items pass (per P4.4 matrix)
5. Only then proceed to commit + deploy

If reviewer cannot determine pass/fail: treat as FAIL.

### P4.4 Per-Batch Reviewer Activation Matrix (NEW — Codex Gap 6)

**Items marked N/A are NOT failures — they are skipped because not applicable to current batch scope.** "All 13 PASS" claim is replaced with "All ACTIVE items PASS, conditional N/A items skipped".

| Item | Batch A | Batch B | Batch C (per task) |
|------|---------|---------|-------------------|
| 1 Scope | ACTIVE | ACTIVE | ACTIVE |
| 2 Deletions | ACTIVE | ACTIVE | ACTIVE |
| 3 PRESERVE 8.3 | ACTIVE | N/A | N/A |
| 4 PRESERVE 8.4 protected | N/A | N/A | ACTIVE (Task 8.4 only) |
| 5 PRESERVE 8.4 internal | N/A | N/A | ACTIVE (Task 8.4 only) |
| 6 PRESERVE 8.5 | ACTIVE | N/A | N/A |
| 7 PRESERVE 8.6 | ACTIVE | N/A | N/A |
| 8 PRESERVE 8.11 | N/A | N/A | ACTIVE (Task 8.11 only) |
| 9 PRESERVE 8.12 worker page | N/A | N/A | ACTIVE (Task 8.12 only) |
| 9b PRESERVE 8.12 actions.ts | N/A | N/A | ACTIVE (Task 8.12 only) |
| 10 TypeScript | ACTIVE | ACTIVE | ACTIVE |
| 11 Build | ACTIVE | ACTIVE | ACTIVE |
| 12 Migration applied | ACTIVE | N/A | N/A |
| 13 No console.error | ACTIVE | ACTIVE | ACTIVE |

**Pass criteria per batch (V3.4 CORRECTED — Codex Gap on counts):**
- Batch A: 9 ACTIVE items must PASS (1, 2, 3, 6, 7, 10, 11, 12, 13)
- Batch B: 5 ACTIVE items must PASS (1, 2, 10, 11, 13)
- Batch C Task 8.4: **7** ACTIVE items must PASS (1, 2, 4, 5, 10, 11, 13)
- Batch C Task 8.11: **6** ACTIVE items must PASS (1, 2, 8, 10, 11, 13)
- Batch C Task 8.12: **7** ACTIVE items must PASS (1, 2, 9, 9b, 10, 11, 13)

---

## SECTION P5 — DEPLOY APPROVAL PAUSES (V3.3 EXPANDED)

### P5.1 Pre-Deploy Checklist (Subagent Self-Verify)

Before any deploy command:
- [ ] All Section 0 verifications completed (P2.1 + V0.13-V0.16 stop rules applied)
- [ ] Migration applied successfully (if in batch — P3 protocol followed)
- [ ] All tasks in current batch completed
- [ ] TypeScript: `npx tsc --noEmit` exit 0
- [ ] Build: `rm -rf .next && npx next build` no errors
- [ ] Reviewer (P4.4 matrix) all ACTIVE items PASS

### P5.2 Pre-Push Pause + V3 Supersede Note (V3.3 EXPANDED — Codex Gap 1)

**⚠️ V3 SUPERSEDE NOTE:** V3 Section 9.2 line 1608 says `git push origin main`. **This is OBSOLETE under V3.3 feature-branch workflow.** All pushes target `feature/feedback-[batch]`, never main directly. V3 commit message template at lines 1600-1607 remains valid.

Before `git push origin feature/feedback-[batch]`:
1. Subagent runs `git diff main --stat` and outputs to Collin
2. Subagent waits for explicit "push" approval
3. Only after approval → push

### P5.3 Pre-Deploy Pause

Before `npx vercel --force`:
1. Subagent confirms preview URL will be generated
2. Subagent outputs the deploy command
3. Subagent waits for explicit "deploy" approval
4. Only after approval → run deploy

### P5.4 Pre-Alias Pause

Before `npx vercel alias`:
1. Subagent outputs preview URL
2. Subagent reminds Collin of UAT scope per P5.5
3. Subagent waits for explicit "alias" approval (Collin tested preview)
4. Only after approval → run alias

### P5.5 Per-Batch UAT Scope (V3.3 EXPANDED — Codex Gaps 4a, 4b, 4c)

**Batch A UAT** (Foundation):
- Production agent.myanants.com still loads
- Admin login still works
- Existing booking detail page unchanged (visual check)
- Existing worker detail page unchanged (visual check)
- Migration: open Supabase Table Editor → `order_feedback` table exists, empty
- New columns on `bookings` table visible: `feedback_link_token`, `feedback_link_sent_at`, `feedback_received_at`

**Batch B UAT** (Public surface — V3.4 ADDED seed-token + missing items):

**⚠️ V3.4 CRITICAL — Seed Token Prerequisite (Codex Gap 9):**

Batch B ships BEFORE Batch C. Task 8.4 (token generation) is in Batch C. Production bookings will have `feedback_link_token = NULL` until Batch C ships. Therefore Batch B UAT MUST manually seed a test token via Supabase SQL Editor.

**Step 0 — Manual seed (run in Supabase SQL Editor BEFORE UAT):**

```sql
-- Seed test token on a completed booking for Batch B UAT
-- Pick any completed booking (status='completed') for testing
UPDATE bookings 
SET feedback_link_token = 'TEST-MA-1234-abc123'
WHERE id = '[paste-completed-booking-uuid]'
  AND feedback_link_token IS NULL;

-- Verify seed succeeded
SELECT id, booking_number, status, feedback_link_token 
FROM bookings 
WHERE feedback_link_token = 'TEST-MA-1234-abc123';
```

**Step 0 cleanup (run AFTER Batch B UAT, before Batch C ships):**

```sql
-- Remove seed token to allow Batch C Task 8.4 to generate real token
UPDATE bookings 
SET feedback_link_token = NULL,
    feedback_received_at = NULL
WHERE feedback_link_token = 'TEST-MA-1234-abc123';

-- Also delete any test order_feedback row created during UAT
DELETE FROM order_feedback 
WHERE comment = 'Test feedback V3.3' OR feedback_token = 'TEST-MA-1234-abc123';
```

**Standard Batch B UAT items:**

- Visit `https://[preview]/r/INVALID` → "Invalid token" state
- Visit `https://[preview]/r/TEST-MA-1234-abc123` → form renders (uses seeded token from Step 0)
- **(V3.7 NEW from V3 line 1680) Non-existent valid-format token:** Visit `https://[preview]/r/MA-9999-XXXXXX` (valid format `[A-Z0-9-]+`, length 13, but token NEVER generated and NOT in `bookings.feedback_link_token` column) → Expected: "token not found" or 404 state, NOT the form render. Tests that valid-format tokens still get DB lookup rejection. Also test API: `curl -X GET https://[preview]/api/feedback?token=MA-9999-XXXXXX` → returns 404 token_not_found per V3 line 1680.
- Stars work (1-5 selection)
- Comment textarea works (500 char max)
- Submit empty rating → disabled
- Submit rating 5 + no comment → success state
- Reload → "Already submitted" state
- API endpoint reachable: `POST /api/feedback` accepts JSON
- **(V3.4 NEW) Rating 0 invalid (V3 line 1675):** POST `/api/feedback` with `rating=0` via curl → returns 400 invalid_input
- **(V3.4 NEW) Rating 6 invalid (V3 line 1676):** POST `/api/feedback` with `rating=6` via curl → returns 400 invalid_input
- **(V3.4 NEW) Booking not completed (V3 line 1681):** Seed token on a booking with status='confirmed' (NOT completed), visit `/r/{token}` → "not completed" or equivalent state
- **(V3.4 NEW) Mobile layout (V3 line 1688):** Open `/r/{token}` on actual mobile device OR Chrome DevTools mobile emulation (iPhone 12 Pro / Pixel 5) → single column, 56px stars touchable, no horizontal scroll
- **(V3.3) Existing-route regression smoke checks:**
  - agent.myanants.com root URL loads (admin login redirect)
  - `/admin/login` page renders normally
  - `/admin/bookings` list page loads (no console errors)
  - `/admin/workers` list page loads (no console errors)
  - One existing booking detail page loads with all C2.3 SMS sections intact

**Batch C UAT** (Existing page mods — V3.4 SPLIT per task ship cycle):

**⚠️ V3.4 NOTE (Codex Gap 10):** P9.3 says Batch C ships per task. UAT MUST be split per task ship cycle. Each sub-cycle gets independent UAT before next task ships.

#### Batch C Task 8.4 UAT (after Task 8.4 ship — token generation only):
- Pre-ship state: cleanup Batch B seed token (per Batch B Step 0 cleanup SQL above)
- Open Supabase SQL Editor, verify `bookings.feedback_link_token` IS NULL on all completed bookings
- Open `/admin/bookings/[completed-booking-id]` → mark booking as complete (or pick already-completed)
- Trigger complete action via existing UI button (Task 8.11 UI not yet shipped — use existing "Complete Job" button)
- Verify in Supabase: `SELECT id, booking_number, feedback_link_token FROM bookings WHERE id = '[booking-id]'` → token populated in format `{booking_number}-{6hex}`
- **(V3.4 NEW from V3 line 1672) Complete booking without lead worker:**
  - Pick a completed booking with no `is_lead=true` assignment
  - Trigger complete action → status updates to 'completed', `feedback_link_token` stays NULL, console.warn logged
  - Verify: `SELECT feedback_link_token FROM bookings WHERE id = '[booking-id]'` → NULL
- Regression: ALL old admin features still work (booking list, worker list, status filters)

#### Batch C Task 8.11 UAT (after Task 8.11 ship — booking detail Survey SMS section):
- Open `/admin/bookings/[completed-booking-with-token]` → Survey SMS section visible (status='completed' AND token present)
- Open `/admin/bookings/[completed-booking-without-token]` → Survey SMS section NOT visible (no lead worker case from Task 8.4 UAT)
- Survey SMS preview shows correct V4 template text with worker_name + token
- Click "Copy Survey SMS" → modal appears (reused C2.3 SmsConfirmModal)
- Click "Yes, SMS sent" → green badge "Sent at [timestamp]"
- Reload page → green badge persists (saved to `bookings.feedback_link_sent_at`)
- Regression check (Apr 22 incident pattern): ALL C2.3 features still work:
  - Worker SMS Copy + modal
  - Customer SMS Copy + modal
  - Cancel Booking button + dialog
  - Status-gated buttons (Assign, Accept, Reject, Start, Complete)
  - Booking info card visible (booking_number, status badge, etc.)
  - Customer info card visible
  - Fee breakdown card visible

#### Batch C Task 8.12 UAT (after Task 8.12 ship — worker page rating display):
- Open `/admin/workers/[worker-id]` → avg_rating + total_feedback_count visible in profile header
- Recent Feedback section visible at bottom (last 10 entries; empty list if no feedback yet)
- Regression check: ALL existing worker page features still work:
  - Basic info (name, phone, township, employment_type, tier)
  - Hours worked / shifts section
  - Payroll / earnings section
  - Worker complaints / fines log
  - Leave log section (if present)
  - Performance metrics

#### Full E2E Flow UAT (after ALL 3 Batch C tasks shipped — V3 Section 9.3):
1. Pick a completed booking with lead worker
2. Trigger complete action → booking detail page → Survey SMS section visible
3. Copy Survey SMS click → modal appears
4. "Yes, SMS sent" click → green "Sent at" timestamp appears
5. Open `/r/[token]` from the actual generated SMS in browser (real token, not seeded)
6. Form renders, stars work, comment textarea works
7. Submit rating 5 + comment "Test feedback V3.4" → success state appears
8. Reload `/r/[token]` → "Already submitted" state
9. Return to admin booking detail → feedback display section now visible with rating + comment
10. Worker detail page → avg_rating updated to reflect new feedback (trigger fired)
11. **(V3.7 NEW from V3 line 1704) Booking cancelled after token sent:** Pick a different completed booking with `feedback_link_token` populated (not yet submitted). Cancel via admin "Cancel Booking" button → booking status changes to 'cancelled'. Visit `/r/[that-token]` → Expected: "not completed" or equivalent state per V3 line 1704 (status check fails on form load, NOT the form render). Tests post-cancellation token graceful handling. Also: existing customer-facing flow unchanged — cancelled booking shows status='cancelled' on admin booking detail (no regression).

#### P5.5.1 V3 Section 10 Test Mapping (NEW — Codex Gap 4b)

| V3 Test | V3 Line | Mapping |
|---------|---------|---------|
| **Unit (10.1)** | | |
| Token generation valid `booking_number` | 1661 | Manual unit test in Batch A (subagent runs once via `node -e`) |
| Token generation empty string throws | 1662 | Manual unit test in Batch A |
| `isValidTokenFormat` valid token | 1663 | Implicit Batch B (valid token renders form) |
| `isValidTokenFormat` SQL injection chars | 1664 | Manual test in Batch B (paste `'; DROP TABLE--` into URL) |
| `renderSurveySMS` exact V4 text | 1665 | Manual unit test in Batch A (compare output to V3 Section 1.1 template) |
| **Integration (10.2)** | | |
| Complete booking with lead worker | 1671 | Batch C Task 8.4 UAT |
| Complete booking without lead worker | 1672 | Batch C Task 8.4 UAT — **add to checklist** |
| Submit feedback first time | 1673 | Batch B UAT (form submit) |
| Submit feedback duplicate | 1674 | Batch B UAT (reload after submit) |
| Rating 0 invalid | 1675 | Batch B UAT — **add to checklist** |
| Rating 6 invalid | 1676 | Batch B UAT — **add to checklist** |
| 501-char comment truncates | 1677 | Batch B UAT (paste 600 chars) |
| Honeypot filled | 1678 | Manual test Batch B (curl with honeypot field) |
| Lookup invalid token format | 1679 | Batch B UAT (`/r/INVALID`) |
| Lookup non-existent token | 1680 | Batch B UAT |
| Booking not completed | 1681 | Manual test Batch B — **add to checklist** |
| Rate limit exceeded | 1682 | Manual test Batch B (10 rapid POSTs via curl) |
| **UI (10.3)** | | |
| Mobile Android/iOS layout | 1688 | Batch B UAT — **add mobile check** |
| Click star 3 | 1689 | Batch B UAT |
| Type 600 chars | 1690 | Batch B UAT |
| Submit without rating | 1691 | Batch B UAT |
| Submit network offline | 1692 | Manual test Batch B (DevTools offline mode) |
| Refresh after success | 1693 | Batch B UAT |
| Invalid token UI | 1694 | Batch B UAT |
| **Edge (10.4)** | | |
| Two ops complete same booking simultaneously | 1700 | **Out-of-scope.** Reason: Race condition extremely rare in 2-3 ops team. Backend UNIQUE constraint on `bookings.id` already protects DB consistency. Manual smoke if real race occurs. |
| Customer clicks 1hr later | 1701 | **Implicit (not explicitly testable).** Reason: Form has no time-based logic; loads identically at any time. Token validity has no TTL. Verified by passing time-based form-load tests (UAT items above). |
| Customer submits twice quickly | 1702 | Manual test Batch B (rapid double-click) |
| Worker deleted after feedback | 1703 | **Out-of-scope.** Reason: No DELETE workflow exists for workers in current system. `order_feedback.worker_id` has no CASCADE delete (V3 Section 5.1.2). If worker deletion is added later, separate spec. |
| Booking cancelled after token sent | 1704 | Manual test Batch C (cancel after Task 8.11 ship) |

**Total V3 tests: 29** (corrected from V3.3 — Codex caught math error). **Mapped to UAT or manual: 26. Out-of-scope (with explicit reasons): 3.**

#### P5.5.2 Out-of-Scope Items — Collin Sign-Off (V3.5 NEW — Codex Tab 3 FAIL)

Codex Tab 3 audit (V3.4 round) flagged that out-of-scope marking needs explicit Collin approval, not Claude assumption. The 3 items below are formally proposed as out-of-scope for V3 Customer Feedback System ship. Collin's review and approval recorded below.

| V3 Test | V3 Line | Proposed Status | Rationale |
|---------|---------|-----------------|-----------|
| Two ops complete same booking simultaneously | 1700 | Out-of-scope, Year 2 if ops scales | Backend UNIQUE constraint on `bookings.id` protects DB. Race condition extremely rare in current 2-3 ops team size. |
| Customer clicks link 1 hour later | 1701 | Implicit verification only (no separate test) | Form has no time-based logic. Token validity has no TTL. Behavior verified passively by all other form-load tests. |
| Worker deleted after feedback | 1703 | Out-of-scope, future spec | No worker DELETE workflow exists in current system. `order_feedback.worker_id` has no CASCADE delete. Will create separate spec if/when worker deletion is added. |

**Collin Approval (Apr 26 2026 chat):** Collin explicitly approved Path B (V3.5 minimal patch) which acknowledges these 3 items as out-of-scope for V3 ship. This row replaces Codex's request for "executable coverage or explicit approved removal" — the explicit approval IS this section.

#### P5.5.3 Batch B Manual Tests — Subagent vs Collin Execution (V3.5 NEW — Codex Tab 3 WARN)

Codex Tab 3 audit (V3.4 round) flagged that Batch B UAT contains items requiring `curl` or DevTools (rate limit, honeypot, network offline, rating 0/6 invalid, SQL injection). Collin operates primarily via browser/Supabase. V3.5 clarifies execution responsibility:

| UAT Item | Tool Required | Executor | V3.5 Process |
|----------|---------------|----------|--------------|
| Rating 0 invalid (V3 1675) | curl | **Subagent** | Subagent runs curl, captures response, reports 400 invalid_input to Collin |
| Rating 6 invalid (V3 1676) | curl | **Subagent** | Same as above |
| Honeypot filled (V3 1678) | curl | **Subagent** | Subagent runs curl with honeypot field, reports 400 |
| Rate limit exceeded (V3 1682) | curl 10 rapid POSTs | **Subagent** | Subagent runs loop, reports 429 on 11th |
| Booking not completed (V3 1681) | Supabase SQL + browser | **Collin** | Collin seeds token on confirmed booking, visits URL, reports state |
| Mobile layout (V3 1688) | Browser DevTools mobile | **Collin** | Collin opens Chrome DevTools, sets device, verifies layout |
| Network offline (V3 1692) | DevTools offline mode | **Collin** | Collin DevTools offline, attempts submit, verifies error toast |
| SQL injection token (V3 1664) | Browser | **Collin** | Collin pastes injection chars into URL, verifies invalid state |

**Process rule:** For all "Subagent" rows above, subagent runs the test command, captures output, reports PASS/FAIL with HTTP status code to Collin. Collin reviews subagent's output, no manual browser/Supabase needed for those items.

### P5.6 Post-Deploy Verification (V3.3 ENUMERATED — Codex Gap 5a)

After alias, hard refresh (Cmd+Shift+R) to bypass CDN cache, then verify these 12 items per V3 Section 9.3 lines 1638-1650:

1. Open `https://agent.myanants.com/admin` — admin loads
2. Pick a completed booking → detail page renders
3. "Survey SMS" section visible with preview
4. Click "Copy Survey SMS" → modal appears
5. Click "Yes, SMS sent" → green sent timestamp
6. Open URL `https://agent.myanants.com/r/{token from preview Survey SMS}` (use real token from step 4)
7. Form renders, stars work, submit disabled until rating
8. Submit rating only (no comment) → success state
9. Reload URL → "Already submitted" state
10. Bad URL `https://agent.myanants.com/r/INVALID` → "Invalid" state
11. Back to admin booking detail → feedback display section visible with rating
12. Worker detail page → avg_rating updated

**Smoke test 1 hour:** monitor `webhook_error_log` table for new errors.

### P5.7 UAT Failure Recovery Protocol (NEW — Codex Gap 5b)

If UAT fails on preview URL (P5.5) or post-deploy verification fails (P5.6):

**Step 1 — Do NOT alias (if pre-alias) OR rollback alias (if post-alias)**

If post-alias rollback needed:
```bash
# Find previous good preview URL from Vercel dashboard
npx vercel alias [PREVIOUS_GOOD_PREVIEW_URL] agent.myanants.com
```

**Step 2 — Branch cleanup**

```bash
# Delete failed working branch locally and remote
git checkout main
git branch -D feature/feedback-${BATCH_NAME}
git push origin --delete feature/feedback-${BATCH_NAME}

# Backup branch stays — DO NOT delete (recovery anchor)
# Verify backup branch still exists
git branch -a | grep "backup/feedback-${BATCH_NAME}-pre-"
```

**Step 3 — Restore production state if needed**

**⚠️ V3 SUPERSEDE NOTE (V3.5 added, V3.6/V3.7 retained):** V3 Section 9.2 line 1621 says "Never use `git push --force` or reset to main." V3.7 P5.7 supersedes this in ONE specific recovery scenario only: post-alias production regression where backup branch restoration is the only path back to known-good state. **Boundary conditions for this exception:**
- (a) UAT/post-deploy verification has DEMONSTRABLY failed (logged in UAT failure incident report)
- (b) Backup branch (P0.2) exists and is verified pushed to origin
- (c) Collin has reviewed P5.7 incident report and given EXPLICIT verbal/written approval
- (d) Subagent does NOT execute force-push autonomously under any circumstances

V3 line 1621 still applies in all OTHER contexts (normal dev, feature branch work, no-incident scenarios).

If production was affected (post-alias issue):
```bash
# Restore from backup branch — ONLY after Collin's explicit approval per boundary above
git checkout main
git pull origin main
git reset --hard origin/backup/feedback-${BATCH_NAME}-pre-${TIMESTAMP}
# Force-push restoration only after Collin explicit approval
# Subagent does NOT force-push on its own
```

**Step 4 — Migration rollback (if migration-related)**

Per P3.2: execute V3 Section 5.4 rollback SQL in Supabase.

**Step 5 — Report incident to Collin**

Report format:
```
=== UAT FAILURE INCIDENT ===
Batch: [batch-a/b/c]
Failed step: [P5.5 item or P5.6 step number]
Symptom: [exact error/wrong behavior]
Branch state: working branch deleted, backup branch preserved
Production state: [unchanged / rolled back to alias X / migration rolled back]
Recommendation: [retry with fix / abandon batch / escalate]
```

Subagent waits for Collin's direction. Do NOT auto-retry without approval.

---

## SECTION P6 — PRODUCTION TRAFFIC SAFETY

### P6.1 Real Page Status Check

Before each batch:
- Collin confirms whether real MyanAnts Facebook Page is connected to Messenger webhook OR test page only

If real page:
- Batch A: SAFE
- Batch B: SAFE
- **Batch C: ELEVATED RISK** — booking detail page is admin-only, but bug regression affects ops daily workflow

If test page only: All batches SAFE.

### P6.2 Customer Impact Surface

This feature does NOT directly affect customer-facing flows in Batch A/B. Batch C affects admin booking detail (ops workflow). No customer-facing UI changes anywhere.

---

## SECTION P7 — SUBAGENT STOP CONDITIONS

| Condition | Action |
|-----------|--------|
| Pre-flight P0.1 fails | STOP. Output exact failure. Wait for Collin. |
| Pre-flight P0.4 unsafe (real page + Batch C) | STOP. Confirm with Collin. |
| V0.x verification fails per P2.1 STOP rules (incl. V0.13-V0.16) | STOP. Output verification result. Wait. |
| Migration apply fails | STOP. Output error. Wait. |
| `npx tsc --noEmit` returns errors after 3 fix attempts | STOP. Output errors. Wait. |
| `npx next build` fails after 3 fix attempts | STOP. Output errors. Wait. |
| Reviewer (P4.4 matrix) fails after 3 fix iterations | STOP. Output reviewer report. Wait. |
| Network/tool error during code generation | STOP. Output context. Wait. |
| Conflicting decision detected (V3 vs V3.7) | STOP. Output both. Wait. |
| Test UAT fails on preview URL | STOP. Do NOT alias. Execute P5.7 recovery protocol. Wait. |

---

## SECTION P8 — CONCURRENT FILE EDITS

### P8.1 Sequential Ordering Rule

When multiple tasks modify the same file:
1. Complete one task fully (including reviewer pass + commit) before next
2. After commit, re-view the file from disk before next task's str_replace
3. Do NOT batch multiple str_replace calls without re-view

### P8.2 Files With Multiple Tasks

| File | Tasks | Order |
|------|-------|-------|
| `app/admin/actions.ts` | 8.4, 8.5, 8.12 helper | 8.4 → 8.5 → 8.12 (sequential, separate commits) |
| All other files | Single task | N/A |

---

## SECTION P9 — BATCH SHIP WORKFLOW

### P9.1 Batch A — Foundation

**Tasks:** 8.1, 8.2, 8.3, 8.5, 8.6

**Files affected:**
- NEW: `supabase/migrations/20260420_feedback_system.sql`, `lib/feedback-token.ts`
- MODIFIED (additive only): `lib/sms-templates.ts`, `app/admin/actions.ts` (3 new actions), `middleware.ts`

**Effort:** ~1.5 hr Collin time.

**Exit criteria:**
- agent.myanants.com loads normally
- order_feedback table exists in Supabase
- bookings table has 3 new columns
- workers table has avg_rating + total_feedback_count
- Trigger `trg_update_worker_rating` exists
- All P4.4 Batch A ACTIVE items PASS

### P9.2 Batch B — Public Surface

**Tasks:** 8.7, 8.8, 8.9, 8.10

**Files affected:** All NEW files at `app/r/*` and `app/api/feedback/*`

**Effort:** ~2 hr Collin time.

**Exit criteria:**
- `/r/INVALID` shows invalid state
- `/r/{valid-token}` shows form
- Form submission creates `order_feedback` row
- Worker `avg_rating` updates via trigger
- All P4.4 Batch B ACTIVE items PASS
- (V3.3 NEW) Existing-route regression smoke checks PASS

### P9.3 Batch C — Existing Page Mods (Per-Task Ship)

**Tasks:** 8.4, 8.11, 8.12 — each task ships separately

**Per-task ship cycle:** New backup branch → Single task implementation → Reviewer (P4.4 task-specific) → Preview deploy → UAT → Alias → Production smoke test → Then next task.

**Effort:** ~2.5-3 hr Collin time.

**Exit criteria (per task):**
- Targeted UAT items pass (P5.5 Batch C section)
- All P4.4 task-specific ACTIVE items PASS
- All previously-shipped features still work (regression test)

### P9.4 Batch Boundary Discipline

**Hard rule:** Each batch ships to production before next batch starts. No batch starts in same chat as previous batch.

**Workflow:**
1. Chat 1 = V3.7 generation + Codex re-audit + Batch A ship
2. Chat 2 = Handoff context paste (P9.5 template) + Batch B ship
3. Chat 3 = Handoff context paste + Batch C ship (3 sub-cycles for 8.4, 8.11, 8.12)

### P9.5 Handoff Document Template (NEW — Codex Gap 5c)

When ending a chat to start the next batch's chat, Collin pastes this template (filled in) as the FIRST message of the new chat:

```
=== MyanAnts Customer Feedback System — Batch [X] Handoff ===

PREVIOUS BATCH OUTCOME:
- Batch shipped: [batch-a / batch-b / batch-c-task-8.4 / etc.]
- Production URL alias: agent.myanants.com (alias to preview [URL])
- Commit SHA on main: [40-char SHA from git log -1 --format=%H]
- Backup branch (preserved): backup/feedback-[batch-name]-pre-[TIMESTAMP]
- Working branch (deleted post-merge): feature/feedback-[batch-name]
- Migration applied: [yes/no — only if Batch A]

VERIFICATION RESULTS (P5.5/P5.6):
- All ACTIVE P4.4 items: [PASS/FAIL counts]
- Post-deploy 12 V3 checks: [PASS count]
- Smoke test 1hr: [no errors / errors found: ...]

KNOWN ISSUES (carried forward):
- [list any non-blocking issues found, or "None"]

NEXT BATCH SCOPE:
- Batch: [batch-b / batch-c]
- Tasks: [list per P9.X]
- New backup branch needed: backup/feedback-[next-batch]-pre-[NEW_TIMESTAMP]
- Files to modify: [list per V3 Section 7.2 and P1.X]
- P4.4 ACTIVE items for this batch: [item numbers]

PRE-FLIGHT REQUIREMENTS:
- Confirm real Messenger page status (P0.4)
- Repo state clean (P0.1)
- Latest main pulled (P0.1)

REFERENCE FILES (in repo):
- SPEC.md (V3 — unchanged across batches)
- SPEC-V3.7-PROTECTIONS.md (this version)

INSTRUCTION TO NEW CHAT:
Read SPEC-V3.7-PROTECTIONS.md FIRST, then SPEC.md.
Where conflicts exist, V3.7 PROTECTIONS takes precedence.
Current batch: [batch identifier].
Apply P0 pre-flight, P1 PRESERVE for current batch tasks only.
Apply P4.4 activation matrix for current batch.
Stop at any P7 condition. Report all checkpoints.
```

---

## SECTION P10 — CHANGELOG

| Version | Date | Change |
|---------|------|--------|
| V3 | Apr 20 2026 | Original SPEC, 1,835 lines |
| V3.1 | Apr 26 2026 | Initial PROTECTIONS patch |
| V3.2 | Apr 26 2026 | Comprehensive PROTECTIONS — 10 V3.1 gaps fixed |
| V3.3 | Apr 26 2026 | All 14 Codex audit gaps fixed (V3.2 round) |
| V3.4 | Apr 26 2026 | All 7 Codex audit gap groups fixed (V3.3 round, 12 sub-items) |
| V3.5 | Apr 26 2026 | All 7 V3.4 round gaps fixed (V0.4 markdown bug + V0.18-V0.21 hidden verifications + 2 stale labels + P5.5.2 sign-off + P5.5.3 execution split + P5.7 boundary) |
| V3.6 | Apr 26 2026 | All 4 V3.5 round FAIL items fixed (Tab 1 cross-task ack + V0.23 token bug fix + V0.19 expansion + V0.22 booking detail projection) |
| **V3.7** | **Apr 26 2026** | **V3.6 round 1 FAIL + 1 WARN addressed:** Tab 3 FAIL #1 (Batch B UAT line added for V3 1680 non-existent valid-format token — `/r/MA-9999-XXXXXX` test + curl 404 token_not_found check); Tab 3 FAIL #2 (Batch C Full E2E UAT step 11 added for V3 1704 booking cancelled after token sent — cancel → visit `/r/[token]` → "not completed" state). Tab 3 WARN (P4.2 "13-item" prompt staleness — already fixed in V3.5, audit prompt artifact only, no V3.7 source change needed). Stop criteria locked: 0 FAIL, ≤2 WARN, ≥27 PASS. |
| **V3.8** | **Apr 27 2026** | **P11 workflow doctrine added** (mega chunk default for PROMPT/HANDOFF drafting, pre-authorized adjustments enumerated, halt-for-Web-Claude criteria scoped, P11 inheritance to future PROMPT.md (C-PROMPT etc.)). Documentation-only patch — no Codex audit round, no code changes, no production impact, no ship trigger. |
| **V3.9** | **Apr 28 2026** | **P11.8 added: Multi-SPEC Topology Z patterns from first empirical ship (Sub-Batch B Apr 28).** Documentation-only patch — no code, no production impact, no ship trigger. |
| **V3.10** | **Apr 28 2026** | **P11.10-P11.15 added: Sub-Batch C afternoon ship lessons (Apr 28 2nd Topology Z application — C1 + C2 + C3 + null-guard).** Documentation-only patch — no code, no production impact, no ship trigger. |

---

## SECTION P11 — Workflow Doctrine (Cross-Batch Drafting + Ship Discipline)

P11.1 Mega chunk default (PROMPT drafting + HANDOFF drafting):
- Default output: 3-5 sections per chat response when drafting long-form documents
- Halt only at strategic boundaries (architecture, scope override, SPEC ambiguity, verification failure)
- NOT per-section halt-and-ask (deprecated pattern from A1 ship era — superseded by Pattern A2-1 + Lesson 8 + B-PROMPT Section 9.1 doctrine)

P11.2 Pre-authorized adjustments (no Web Claude approval needed):
- Line number corrections (filesystem ground-truth)
- Typo fixes
- Shell escape pattern fixes (single quotes, brace grouping for bash precedence)
- Format consistency
- Cross-reference numbering alignment
- Lesson verbatim citation (vs paraphrase)

P11.3 HALT for Web Claude (audit chat) ONLY for:
- Strategic decisions (architecture, scope override, CTO Decision N override)
- SPEC ambiguity requiring founder adjudication
- Cross-batch numbering scheme changes
- Verification gate failures (V0.x HARD STOP, byte-level diff non-empty)
- PRESERVE clause violations

P11.4 Self-audit before output (mandatory):
- Re-read predecessor PROMPT.md target structure
- Verify all line numbers via filesystem
- Cross-check decisions blocks for completeness
- Apply P11.2 pre-authorized adjustments inline
- Output FINAL self-audited chunk

P11.5 Web Claude audit role:
- Strategic review only (NOT error-detection layer)
- Pattern recognition + risk surfacing
- CTO decision adjudication
- Cross-batch numbering scheme decisions

P11.6 HANDOFF save method:
- Write tool atomic save (preferred over heredoc for markdown content fidelity per A1 Lesson 7 + B-PROMPT improvement)
- Post-save verify: ls -la + wc -l + head -20 + tail -10

P11.7 Inheritance:
- All future PROMPT.md files (C-PROMPT, D-PROMPT, etc.) inherit P11 via Section 1 reading order
- B-PROMPT Section 9.1 contained doctrine inline (B-PROMPT shipped before V3.8 patch); future versions reference V3.8 P11 directly
- Subagent project memory feedback_workflow_doctrine.md remains synced with V3.8 P11

---

## SECTION P11.8 — Multi-SPEC Topology Z Patterns (Apr 28 2026 ship lessons)

P11.8.1 Pattern empirical validation:
- 3 sub-SPECs split → 3 worktrees → 3 parallel Implementors → Reviewer cross-SPEC → sequential merge
- 1st apply Apr 28 2026 (Sub-Batch B feedback system): clean ship, 4 files 465 insertions, 0 deletions
- Active engagement: ~1.5 hr (vs single-SPEC ~12 hr Apr 27 baseline)
- 8x reduction in active engagement validated empirically

P11.8.2 .env.local worktree auto-copy pattern:
- Worktree session lacks .env.local (gitignored, not propagated by .worktreeinclude)
- Implementor + Reviewer both need .env.local for build verification
- Manual copy from main repo: cp /Users/aungpaing/Documents/myanants-agent/.env.local .claude/worktrees/{worktree}/.env.local
- Future enhancement: post-worktree-create hook for auto-copy
- Document in worktree create command: "After creating worktree, copy .env.local from main repo"

P11.8.3 Vercel post-deploy verification — vercel alias ls (NOT x-vercel-id):
- x-vercel-id is per-request trace (region::pop-timestamp-trace), NOT deployment slug
- Authoritative alias verification: npx vercel alias ls
- Output shows alias → deployment mapping directly
- Use for: agent.myanants.com → expected deployment ID, review.myanants.com PRESERVE intact check

P11.8.4 Stub-removal merge gate --theirs resolution:
- Multi-SPEC pattern with stub strategy (Decision 2 in Sub-Batch B)
- Merge order: stub-shipping branch FIRST, real-shipping branch LAST
- Conflict on shared file (StatePages.tsx) at merge of real-shipping branch
- Resolution: git checkout --theirs <file> + git add + git commit --no-edit
- Post-merge gate: grep -c "return null" + grep -c "// STUB:" (both expect 0)

P11.8.5 Cross-SPEC merge order analysis (PROACTIVE):
- Reviewer Phase 6 must analyze merge order before authorizing merge sequence
- Original plan API → UI-STATES → UI-FORM would have UI-FORM stub overwrite real (WRONG)
- Corrected order API → UI-FORM → UI-STATES (real ships last, overrides stub)
- General rule: stub-shipping branch BEFORE real-shipping branch in sequential merges

P11.8.6 Strategic halt empirical validation:
- Implementor + Reviewer + Subagent all demonstrated correct halt-for-strategic-decisions
- Examples (Apr 28 ship): merge order ambiguity (Reviewer caught), smoke test mismatch (Subagent caught)
- Pattern healthy: per-step halt-and-ask deprecated, strategic boundary halt validated

P11.8.7 Inheritance:
- All future PROMPT.md files (C-PROMPT, D-PROMPT, etc.) inherit P11.8 via Section 1 reading order
- V3.9 supersedes V3.8 — current sub-SPECs (B-SPEC-API, B-SPEC-UI-STATES, B-SPEC-UI-FORM) ship-complete, no retroactive update needed

---

## SECTION P11.10-P11.15 — Sub-Batch C Apr 28 Afternoon Ship Lessons

P11.10 Sub-SPEC drafting full file scan + dual-surface inventory mandate:
- Sub-SPEC drafter MUST scan target file's full content (not just line range)
- Identify ALL existing UI surfaces related to ship topic
- Identify ALL state declarations + imports + fetch logic
- Cross-reference upstream ship documentation (e.g., Apr 20 P0.4 + A1 + A2)
- Explicit "PRESERVE" or "REPLACE" decision per surface
- Empirical proof: Apr 28 today C2 ship halted because Apr 20 P0.4 client-side feedback display (page.tsx L169-174 state + L184-190 fetch + L592-636 JSX) was omitted from sub-SPEC PRESERVE list — required ad-hoc PL-2-8 supersession authorization mid-ship

P11.11 Content-anchored PRESERVE verify pattern:
- Line-anchored verify (sed -n '<start>,<end>p') is fragile for insertion-direction changes (insert BEFORE shifts target line numbers)
- Content-anchored verify (grep for section header anchor + extract span + diff/md5) is universally robust across insert directions
- For PRESERVE blocks where insertion BEFORE shifts line positions, MANDATORY content-anchored grep
- Empirical proof: Apr 28 today C3 ship — V3 BEFORE L298 placement shifted Apr 20 P0.4 worker_feedback section to L329; line-anchored sed against pre-shift L298-L324 would have falsely reported regression. Content-anchored md5 (0b93d81e0a13cd55c7e5f355b256fd71) against new L329-L354 confirmed byte-identical preservation

P11.12 Type-extension authorization for upstream-shipped schema fields:
- Sub-SPEC PRESERVE block MUST include explicit clause:
  "PRESERVE: server action function bodies untouched. AUTHORIZED: type definition extensions for upstream-shipped schema fields per [upstream HANDOFF reference]."
- Upstream-shipped schema fields (e.g., A1 migration adding columns) require local TypeScript type definitions to recognize them
- Without this clause: implementor halts on TS2339 ("Property 'X' does not exist on type Y") — requires ad-hoc orchestrator authorization mid-ship
- Empirical proof: Apr 28 today C2 ship 1st halt — BookingDetailRow type lacked A1-shipped feedback fields (feedback_link_token, feedback_received_at, feedback_link_sent_at), required ad-hoc PL-2-7 authorization

P11.13 Edit tool trailing-whitespace silent normalization caveat:
- Edit tool may strip trailing whitespace inside edits, causing PRESERVE byte-diff violations
- Post-edit MUST verify via git diff (V3.9 P1.7 highest-risk file mandate already enforces this)
- Detection pattern: PRESERVE function content unchanged but trailing whitespace lost (visible in git diff as " "→"" diff lines)
- Mitigation: Python byte-write rollback for trailing-whitespace-only diffs (Edit cannot reproduce exact bytes; Python `open('rb').write(bytes)` can)
- Empirical proof: Apr 28 today C3 Implementor caught Edit tool stripping trailing whitespace inside C2 PRESERVE function on first append, rolled back via Python byte-write. Final commit byte-perfect

P11.14 Smoke test instruction precision:
- Smoke test instruction MUST distinguish:
  * Unexpected 404 = route missing from build manifest → HALT
  * Expected 404 = route deployed but invalid-input triggers notFound() (Apr 20 P0.4 design pattern) → PASS
- Smoke test instruction MUST capture production baseline empirically pre-deploy (e.g., curl current production for same path; if production also 404 → that's the baseline, not a regression)
- Smoke compare against baseline, NOT assumed behavior
- Empirical proof: Apr 28 today Phase 18 review.myanants.com root 404 over-specification — orchestrator's "Expected: 200" was incorrect; actual production baseline = 404 (no root handler in P0.4 deployment, /review/[order] route only). Subagent halt-and-ask correctly disambiguated before alias swap

P11.15 Production UI copy empirical capture during sub-SPEC drafting:
- Sub-SPEC drafter MUST capture current production UI copy verbatim
- V3 SPEC ideal copy may diverge from production reality (e.g., "Send Survey SMS" V3 vs "Copy Survey SMS" production)
- Document ideal copy + production copy + chosen copy in sub-SPEC (with rationale)
- Empirical proof: Apr 28 today UAT Step 4 — V3 SPEC documented "Send Survey SMS" but production UI shows "Copy Survey SMS" reflecting the semi-automated workflow reality (no SMS gateway integrated; admin copies + pastes into messaging app)

P11.16 Inheritance:
- All future PROMPT.md / sub-SPECs (D-PROMPT, etc.) inherit P11.10-P11.15 via Section 1 reading order
- V3.10 supersedes V3.9 — Sub-Batch C ship-complete, no retroactive update to C-SPEC-* sub-SPECs needed (they shipped under V3.9 with mid-ship ad-hoc authorizations now codified for D-batch onwards)

---

## SECTION P12 — Pre-Existing Production Bugs (NOT Apr 28 Ship Caused, Future Priority)

Documented Apr 28 2026 close — discovered during UAT (Phase 19) but unrelated to A1/A2/B/C ship scope. These are existing production defects predating Apr 27 feedback-system work; deferred to future ship cycle.

P12.1 /api/admin/price-preview returns 400 with "service_id and booking_date required":
- Symptom: new booking creation flow blocked at price preview step
- Root cause: not investigated (out of Apr 28 scope)
- Impact: admin cannot create new booking via UI; workaround = direct DB insert
- Priority: HIGH (booking creation is critical admin path)

P12.2 Booking discard server action returns non-success path that client doesn't surface:
- Symptom: discard button loops back to confirmation modal instead of completing
- Root cause: server action returns {error: ...} but client treats it as pending; not investigated
- Impact: admin cannot cancel bookings via UI; workaround = direct DB update
- Priority: HIGH (booking cancellation is critical admin path)

---

## DOCUMENT END

V3 SPEC + V3.8 PROTECTIONS = complete execution contract.

**3 layers of prevention:**
- Layer 1: Source re-read mandate (P1)
- Layer 2: Mechanical reviewer checklist (P4.2 14 items + P4.4 matrix)
- Layer 3: 3-batch incremental ship (P9)

**Codex audit cycle:** V3.2 (9 FAIL) → V3.3 (4 FAIL) → V3.4 (4 FAIL) → V3.5 (2 FAIL) → V3.6 (1 FAIL + 1 WARN) → V3.7 (re-audit pending). V3.7 closes V3.6 round 2 UAT documentation items.

**Stop criteria (locked Apr 26 2026):** 0 FAIL, ≤2 WARN, ≥27 PASS. If V3.8 still has new FAILs from different categories — practical loop hit. Ship with documented residuals.

Subagent: read V3 SPEC + this file. Identify current batch (P9). Execute P0 → P2 stop checks (incl. V0.13-V0.23 — 23 verifications total) → P1 PRESERVE (with P1.2 V3 Task 8.2 token uppercase override) → P3 migration → P4 reviewer (P4.2 14 items + P4.4 matrix) → P5 deploy pauses (P5.5 with seed-token for Batch B + V3.7 NEW non-existent token UAT, split UAT for Batch C + V3.7 NEW step 11 cancelled booking, P5.5.2 out-of-scope sign-off, P5.5.3 execution split; P5.7 if UAT fails with V3 line 1621 boundary). STOP at any P7 condition.
