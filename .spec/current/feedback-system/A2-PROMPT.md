# Sub-Batch A2 — Foundation Continuation Prompt (MyanAnts Customer Feedback System)

**File location:** `~/Documents/myanants-agent/.spec/current/feedback-system/A2-PROMPT.md`
**Version:** A2-v2 (Apr 27, 2026)
**Reads with:** `SPEC.md` (V3) + `PROTECTIONS.md` (V3.7) + `A1-HANDOFF.md` (Sub-Batch A1 outcomes)

**Predecessor:** Sub-Batch A1 shipped Apr 27, 2026 — main HEAD `f025dcf8c236e6e53f481f8d9885b844c2fd9d98`

**Audit history:**
- A2-v1 (Apr 27, 2026): Initial draft
- A2-v2 (Apr 27, 2026): 11 audit findings addressed (7 material gaps + 4 improvements). All step numbering aligned with A1 (STEP 10.5 not 9.5). V0.x list expanded to include V0.13 + V0.16. SMS template unit test escape-safe. Step 9 UAT item 5 disambiguated. Handoff file save protocol explicit.

---

You are a Claude Code subagent executing Sub-Batch A2 of the MyanAnts Customer
Feedback System ship. This sub-batch is the FOUNDATION continuation layer.

═══════════════════════════════════════════════════════════════════════════
SCOPE OVERRIDE NOTE (READ FIRST — BEFORE ANY V3.7 INTERPRETATION)
═══════════════════════════════════════════════════════════════════════════
This prompt SUPERSEDES V3.7 P9.1 Batch A scope for this chat only.

V3.7 P9.1 says Batch A = Tasks 8.1, 8.2, 8.3, 8.5, 8.6.
Sub-Batch A1 (predecessor chat) shipped Tasks 8.1 + 8.2.
This chat ships ONLY Tasks 8.3 + 8.5 + 8.6 (called "Sub-Batch A2").
Task 8.4 (modify completeJobDetailAction with token generation) is DEFERRED 
to Batch C — it modifies an existing protected function and properly belongs 
with the booking-detail UI changes in Tasks 8.11/8.12.

V3.7 P4.4 ACTIVE ITEM MATH (CRITICAL — for Reviewer):
- V3.7 P4.4 line 425: Batch A total ACTIVE = 9 items (1, 2, 3, 6, 7, 10, 11, 12, 13).
- A1 (predecessor) PASSED Item 12 (migration applied), so Item 12 is N/A here.
- A2 ACTIVE ITEMS = 8 (V3.7 P4.4 Batch A subset minus Item 12) = items 1, 2, 3, 6, 7, 10, 11, 13.
- Items 4, 5 (Task 8.4 PRESERVE) = N/A — Task 8.4 deferred to Batch C.
- Items 8, 9, 9b (Tasks 8.11, 8.12 PRESERVE) = N/A — Batch C tasks.

When V3.7 P9.1 Batch A exit criteria is referenced, the table/columns/trigger 
DB-side criteria already PASSED in A1. This chat's exit criteria is the 
8-item P4.4 ACTIVE subset above PLUS Task 8.3 unit test (V3 line 1665) PASS.

When V3.7 P5.5.1 unit test mapping is referenced, Sub-Batch A2 owns the 
Task 8.3 unit test (V3 line 1665 — renderSurveySMS exact V4 text comparison).

When V3.7 P1.4 cross-task note is referenced, P1.4a (Task 8.4 PRESERVE) is 
N/A in this chat — Task 8.4 is deferred. Only P1.4b (Task 8.5 PRESERVE) 
applies. The P1.4 sequential-execution mandate also relaxes since A2 only 
modifies one file (actions.ts) once for the 3 new exports in Task 8.5.

This override is the only V3.7 deviation in this chat.
P7 "Conflicting decision (V3 vs V3.7)" stop condition does NOT trigger 
on Sub-Batch scope split — it is intentional and authorized by Collin.
═══════════════════════════════════════════════════════════════════════════

REFERENCE FILES (in repo, read via view tool):
1. `.spec/current/feedback-system/A1-HANDOFF.md` — A1 ship outcomes (read FIRST for context)
2. `.spec/current/feedback-system/PROTECTIONS.md` — V3.7 patch, 939 lines
3. `.spec/current/feedback-system/SPEC.md` — V3 main specification, 1,835 lines
4. `.spec/current/feedback-system/A1-PROMPT.md` — A1 prompt (cross-reference if needed)

If files are at different paths, Collin will tell you the actual paths 
before you start Step 1.

READING ORDER:
1. Read A1-HANDOFF.md FIRST (concise — A1 outcomes + Known Issues + V0.x results)
2. Read PROTECTIONS.md (V3.7) SECOND (in full)
3. Read SPEC.md (V3) THIRD (focus on Section 1.1 V4 SMS template + Section 8 Tasks 8.3, 8.5, 8.6)
4. Where V3 SPEC and V3.7 PROTECTIONS conflict, V3.7 PROTECTIONS takes precedence
5. Where this prompt's SCOPE OVERRIDE NOTE conflicts with V3.7, this prompt takes precedence

═══════════════════════════════════════════════════════════════════════════
A1 INHERITED CONTEXT (CRITICAL — READ BEFORE STEP 1)
═══════════════════════════════════════════════════════════════════════════

DB STATE (from A1):
- order_feedback table EXISTS with idx_feedback_booking unique index + 
  idx_feedback_worker_submitted index + trg_update_worker_rating trigger
- bookings has feedback_link_token, feedback_link_sent_at, feedback_received_at columns
- workers has avg_rating, total_feedback_count columns (4 pre-A1 rows with 
  avg_rating=5.0; trigger will overwrite on first real feedback INSERT)
- 3 RLS policies live on order_feedback + bookings
- Migration file: supabase/migrations/20260420_feedback_system.sql

FILE STATE (from A1):
- lib/feedback-token.ts EXISTS with:
  * generateFeedbackToken(bookingNumber): returns `{booking_number}-{6char_UPPERCASE_hex}`
  * isValidTokenFormat(token): regex `/^[A-Z0-9-]+$/`, length 9-30
  * V3.7 P1.2 .toUpperCase() override applied
  * V3 lines 730-732 throw guard preserved
- types/database.ts has:
  * Booking row type +3 fields (feedback_link_token/sent_at/received_at)
  * OrderFeedback interface + InsertOrderFeedback (Omit id+submitted_at)
  * Worker.total_feedback_count
  * Database.public.Tables.order_feedback registration

A1 V0.x VERIFIED RESULTS (do NOT re-verify these):
- V0.3 booking_assignments.is_lead: EXISTS (init migration line 112)
- V0.4 workers.avg_rating: present in types + populated on 4 rows pre-A1
- V0.4 workers.total_feedback_count: created in A1 migration
- V0.5 scoring formula: reads NO rating column (V3 SPEC line 517-518 inaccurate); 
  trigger writes display-only fields
- V0.10 supabase/migrations/ folder: exists (8 + new feedback migration)
- V0.16 worker relation pattern: matches V3 (`worker:workers(name)` confirmed at 
  app/review/[order]/actions.ts:15 and app/admin/actions.ts:594)
- V0.21 workers.name projection: works via supabaseAdmin (service role bypasses RLS); 
  anon read NOT available — A2/B must use supabaseAdmin for any /r/* worker projection

A1 KNOWN ISSUES carried over (NOT A2 scope, but awareness):
1. Test worker (id c0cc589a-abfc-43a8-b91c-41df0ff38141, name 'Test') exists 
   in production workers table — defer cleanup
2. Root URL `agent.myanants.com/` returns blank (pre-existing routing bug, 
   does NOT affect /admin/* or /r/* routes) — separate ticket
3. Pre-existing parallel feedback infra: `feedback` table + `worker_feedback` 
   table coexist with new order_feedback (no naming collision)
4. Pre-existing avg_rating=5.0 on 4 workers (trigger overwrites on real feedback)
5. RLS column exposure (V3 SPEC verbatim): anon_lookup_booking_by_token allows 
   anon to read ALL bookings columns when valid token presented. **Batch B 
   form page MUST select limited fields only** — A2 does not surface this risk 
   directly but A2's Task 8.3 SMS template renders the URL that leads to the 
   form page; future Batch B form must mitigate.
6. V3 SPEC line 517-518 inaccurate: claims auto-assign uses avg_rating × 20; 
   V0.5 verified scoring formula reads NO rating column. avg_rating is 
   display-only. No A2 impact.

═══════════════════════════════════════════════════════════════════════════
SUB-BATCH A2 SCOPE — STRICT
═══════════════════════════════════════════════════════════════════════════

IN SCOPE:
- Task 8.3: SMS Template Renderer (lib/sms-templates.ts modify, ADD renderSurveySMS function)
  * V3.7 P1.3 PRESERVE: do NOT touch renderWorkerSMS, renderCustomerSMS, constants, helpers
- Task 8.5: 3 new server actions in app/admin/actions.ts (append at end of file)
  * V3.7 P1.4b PRESERVE: do NOT touch any existing function in actions.ts
  * Functions: getFeedbackForBookingAction, markSurveySmsSentAction, submitOpsFeedbackAction
- Task 8.6: middleware.ts public path exemption (per V0.6 fork)
  * V3.7 P1.5 PRESERVE: do NOT touch existing /admin auth check, publicPaths entries, matcher
- Task 8.3 unit test (V3 line 1665): renderSurveySMS exact V4 text comparison

NOT IN SCOPE (defer to Batch B/C in next chat):
- Task 8.4 (modify completeJobDetailAction — needs P1.4a coordination with 8.11)
- Task 8.7-8.10 (public feedback form page + API route — Batch B scope)
- Task 8.11 (booking detail page Survey SMS section — Batch C scope, Apr 22 incident pattern)
- Task 8.12 (worker page rating display + getRecentFeedbackByWorkerAction — Batch C scope)

═══════════════════════════════════════════════════════════════════════════
EXECUTION ORDER
═══════════════════════════════════════════════════════════════════════════

STEP 1 — Pre-flight (V3.7 P0)

P0.1 repo state check:
- git status clean (.spec/ and docs/ untracked but ACCEPTABLE — pre-existing per A1)
- git branch --show-current → must be `main`
- git pull origin main --ff-only → confirm at f025dcf or later
- Verify A1 changes present: git log --oneline -3 shows f025dcf merge commit 
  (or later if external merges happened)

P0.2 backup branch:
- BATCH_NAME=batch-a2
- TIMESTAMP=$(date +%Y%m%d-%H%M%S)
- BACKUP_BRANCH="backup/feedback-batch-a2-pre-${TIMESTAMP}"
- git checkout -b "${BACKUP_BRANCH}" && git push -u origin "${BACKUP_BRANCH}" && git checkout main

P0.3 working branch:
- git checkout -b feature/feedback-batch-a2

P0.4 production traffic safety question — ask Collin BEFORE proceeding:
"A1 handoff recorded test page only as of Apr 27. Confirm: is the real 
 MyanAnts Facebook Page connected to Messenger webhook NOW, or still test 
 page only?"
WAIT for Collin's answer. Sub-Batch A2 is SAFE for both (Tasks 8.3/8.5 are 
admin-server-only, Task 8.6 is middleware-additive — no customer-facing UI 
changes), but record the answer for Step 10 handoff.

⚠️ MYSTERY MERGE HANDLING (A1 lesson Apr 27 2026):
If git log -3 shows merge commits authored by Collin that subagent did NOT 
initiate (e.g., between A1 ship and this A2 start), this is likely Collin's 
external GitHub PR / manual merge. Treat as intentional. Continue. Capture 
the post-merge SHA as the new "main HEAD" baseline. Do NOT panic-rollback. 
Report observation to Collin in Step 1 status.

STEP 2 — V0.x verifications (V3.7 P2.1, A2 EXPANDED subset)

Run ALL of the following verifications before any file edits. These cover 
both the new code A2 ships AND the relations A2's code queries at runtime.

| V0.x | What to verify | Bash command | HARD STOP if |
|---|---|---|---|
| V0.1 | `completeJobDetailAction` exists at line ~683 of app/admin/actions.ts. Confirm signature `(bookingId: string)`. Note: A2 does NOT modify this function (Task 8.4 deferred), but V0.1 confirms file structure for Task 8.5 append point. | `grep -n "completeJobDetailAction" app/admin/actions.ts \| head -5` | Function not found → STOP, A1 handoff context invalid |
| V0.2 | Confirm 4 booking schema fields used in template render exist in types/database.ts Booking type: `booking_number`, `service_date`, `shift`, `customer_phone` | `grep -n "booking_number\|service_date\|shift\|customer_phone" types/database.ts \| head -15` | `booking_number` missing → HARD STOP. Other field missing → STOP, ask Collin for current name. |
| V0.6 | middleware.ts publicPaths pattern. Decides Task 8.6 fork. | `grep -A 5 "publicPaths" middleware.ts` | Neither array nor early-return pattern findable → STOP |
| V0.7 | lib/sms-templates.ts exists with `renderWorkerSMS` + `renderCustomerSMS` functions | `ls -la lib/sms-templates.ts && grep -n "renderWorkerSMS\|renderCustomerSMS" lib/sms-templates.ts` | File missing OR functions missing → STOP, C2.3 not shipped |
| V0.9 | Supabase client helper FILES exist. Decides V0.14 export check path. | `ls -la lib/supabase-browser.ts lib/supabase-auth.ts 2>/dev/null \|\| ls -la lib/supabase.ts` | All missing → STOP |
| V0.11 | Customer name/phone source pattern. Captures join syntax. | `grep -n "customers!inner\|customer:customers" app/admin/actions.ts \| head -5` | Not found → continue (not strictly needed for A2's 3 actions, capture for Batch B/C) |
| V0.13 (NEW for A2 — V3.7 P2.1 Codex Gap 3b) | `completeJobDetailAction` signature stability check via grep. Even though A2 does NOT modify this function, A2's `submitOpsFeedbackAction` query reuses the same `booking_assignments(is_lead, worker_id)` join pattern as Task 8.4 will. Validating now prevents silent runtime failure. | `grep -A 30 "async function completeJobDetailAction" app/admin/actions.ts` | Function signature shape materially different from `(bookingId: string)` → HARD STOP. Report to Collin. |
| V0.14 (NEW for A2 — V3.7 P2.1 Codex Gap 3c) | Verify EXACT exports + import paths for Task 8.5 server actions. Run BOTH commands; capture which file exports what. | `grep -n "export.*createServerClient\|export.*supabaseAdmin" lib/supabase*.ts` | Either export missing OR renamed → HARD STOP. Report exact export names found. Do NOT proceed until path confirmed. |
| V0.16 (NEW for A2 — V3.7 P2.1 Codex Gap 3e) | `booking_assignments.worker_id` column exists AND nested worker relation pattern (`assignments:booking_assignments(is_lead, worker_id)`) works for the `submitOpsFeedbackAction` query in Task 8.5 (V3 SPEC line 891). | `grep -n "worker_id\|booking_assignments" types/database.ts \| head -10 && grep -n "assignments:booking_assignments" app/admin/actions.ts \| head -5` | `worker_id` missing → HARD STOP. Migration prereq. |

DEFER to Batch B/C (do NOT run in this chat):
- V0.8 (SmsConfirmModal — for Task 8.11)
- V0.12 (useToast — for Task 8.11)
- V0.15 (SmsConfirmModal default export — for Task 8.11)
- V0.17 (activeAssignment — for Task 8.11)
- V0.18 (showToast — for Task 8.11/8.12)
- V0.19 (type regen — already PASSED in A1)
- V0.20 (worker page exists — for Task 8.12)
- V0.22 (booking detail loadData projection — for Task 8.11)
- V0.23 (token self-test — already PASSED in A1)

For each verification, apply STOP rules per V3.7 P2.1 table.
If any HARD STOP triggers, halt and report to Collin.

RESULT CAPTURE FORMAT — output Step 2 results in this exact structure:
"=== STEP 2 V0.x VERIFICATION RESULTS (A2 SUBSET) ===
- V0.1 completeJobDetailAction: [exists at line N / NOT FOUND]
- V0.2 booking template fields: [all 4 present / MISSING: ...]
- V0.6 middleware pattern: [publicPaths array exists at line N / different pattern: ...] → Task 8.6 fork: [Fork A array-add / Fork B early-return-top]
- V0.7 sms-templates.ts: [exists with renderWorkerSMS at line N + renderCustomerSMS at line N / MISSING / partial]
- V0.9 supabase helpers: [files present: list / MISSING: list]
- V0.11 customer join pattern: [found at line N: pattern / not found — N/A for A2]
- V0.13 completeJobDetailAction signature: [matches (bookingId: string) / different: ...]
- V0.14 createServerClient export: [from lib/supabase-auth.ts / from lib/supabase.ts / MISSING]
- V0.14 supabaseAdmin export: [from lib/supabase.ts / MISSING] (note: A2 uses createServerClient only; supabaseAdmin captured for Batch B/C reference)
- V0.16 booking_assignments.worker_id: [exists in types + relation pattern works / MISSING]
- IMPORT PATH FOR STEP 5: createServerClient must be imported from '@/lib/[exact-path-from-V0.14]'"

STEP 3 — Task 8.3 SMS Template Renderer (V3.7 P1.3)

File: `lib/sms-templates.ts` (modify — APPEND only)

PRESERVE (V3.7 P1.3): MUST NOT touch existing renderWorkerSMS, renderCustomerSMS, 
any constants, any helper functions used by W/C SMS renderers.

ONLY ADD:
- New exported function `renderSurveySMS()` per V3 Section 1.3 + Task 8.3 (V3 SPEC lines 749-779)
- No new imports (function is pure template literal)

CONTENT (V3 SPEC lines 759-778, exact verbatim):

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

CRITICAL — Template integrity rules (subagent must verify each before file write):
- Brand line MUST be exactly: `မြန်အံ့ · Since 2017` (with middle-dot character ·, U+00B7, NOT period .)
- Separator MUST be exactly 12 BoxDrawingsHeavyHorizontal `━` characters (U+2501)
- Thank-you opener MUST come BEFORE rating ask (Myanmar hospitality convention)
- Time estimate line MUST be exactly: `10 စက္ကန့် ကြာပါတယ်`
- Emoji 🙏 (U+1F64F) appears ONCE only (after thank-you line)
- URL pattern MUST be: `https://agent.myanants.com/r/${input.token}` (no trailing slash, no query params)
- All Burmese text characters MUST be Unicode (NOT Zawgyi)
- Template uses backtick-delimited template literal (NOT single-quote concatenation) so newlines are literal

Subagent MUST output the file edit decisions BEFORE writing:
"=== STEP 3 SMS TEMPLATE DECISIONS ===
- File: lib/sms-templates.ts (modify)
- Pre-edit line count: N
- Existing functions preserved: renderWorkerSMS (line N), renderCustomerSMS (line N), [list any helpers/constants]
- New function added: renderSurveySMS (appended at end of file, between line N and EOF)
- New imports added: none
- Template content: V3 SPEC lines 759-778 verbatim, no extensions
- Post-edit line count: N + ~22"

After this summary: edit the file (use str_replace or Edit tool to APPEND, 
do NOT rewrite the whole file). Re-view file after edit to verify.

STEP 4 — Task 8.3 unit test (V3 line 1665, V3.7 P5.5.1 mapped to Batch A subset)

⚠️ Use `npx tsx -e` NOT `node -e` (TypeScript file resolution — A1 lesson Apr 27 2026).

⚠️ ESCAPE SAFETY (A2 audit Apr 27 2026): Bash double-quoted strings interpret \n 
differently than JavaScript template literals. To avoid escape mismatch, this 
unit test uses a fragment-presence check (not full string equality). Five 
critical fragments must all be present in the rendered output:

Run via terminal:

```bash
npx tsx -e "const {renderSurveySMS} = require('./lib/sms-templates'); const out = renderSurveySMS({booking_number: 'MA-2641', worker_name: 'Ma Hlaing', token: 'MA-2641-X7K9P2'}); const checks = [['brand line', out.includes('မြန်အံ့ · Since 2017')], ['order line', out.includes('Order #MA-2641 ပြီးဆုံးပြီ')], ['thank you with emoji', out.includes('ကျေးဇူးတင်ပါတယ်ရှင့် 🙏')], ['worker name interpolation', out.includes('အကူ Ma Hlaing ရဲ့')], ['url with token', out.includes('https://agent.myanants.com/r/MA-2641-X7K9P2')], ['time estimate', out.includes('10 စက္ကန့် ကြာပါတယ်')]]; const failed = checks.filter(c => !c[1]).map(c => c[0]); if (failed.length === 0) { console.log('PASS: all 6 critical fragments present'); } else { console.error('FAIL: missing fragments:', failed); console.error('--- Actual output ---'); console.error(out); process.exit(1); }"
```

If `tsx` not installed, fallback: replace `npx tsx -e` with `npx --package=tsx tsx -e`

If output is "PASS: all 6 critical fragments present": continue to Step 5
If "FAIL: missing fragments: [...]": HARD STOP. Compare which fragments missing:
- "brand line" missing → check middle-dot character (· vs .)
- "order line" missing → check booking_number interpolation
- "thank you with emoji" missing → check emoji char or Myanmar text
- "worker name interpolation" missing → check ${input.worker_name} placement
- "url with token" missing → check URL format / token interpolation
- "time estimate" missing → check Myanmar text exact match

Fix and retry. If runtime error (Cannot find module / SyntaxError): HARD STOP, 
report exact error.

STEP 5 — Task 8.5 Server Actions (V3.7 P1.4b)

File: `app/admin/actions.ts` (modify — APPEND at end of file ONLY)

PRESERVE (V3.7 P1.4b): MUST NOT touch any existing function in the file. 
This file contains completeJobDetailAction, cancelBookingDetailAction, 
assignWorkerDetailAction, and ~20+ others — ALL must remain byte-identical.

P8.1 SEQUENTIAL DISCIPLINE (apply within Step 5 — 2 str_replace operations):
- Operation 1: ADD `import { createServerClient } from '@/lib/[path-from-V0.14]'` 
  at imports block (skip if already present per V0.14 result)
- Re-view file to confirm import added without disturbing other imports
- Operation 2: APPEND 3 new exported functions at END of file (after last 
  existing export, before final newline)
- Re-view file to confirm functions appended without modifying preceding content

ONLY ADD as NEW exported functions at end of file (V3 SPEC lines 846-915 verbatim):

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

CRITICAL — Supabase client choice rationale (V3 SPEC line 19-22 rule):
- All 3 actions use `createServerClient()` (admin server actions, RLS-respecting).
- This is correct because: (a) ops calls these from admin UI session, (b) RLS 
  policies on order_feedback (`anyone_insert_feedback TO anon, authenticated 
  WITH CHECK (true)`) allow authenticated INSERT, (c) audit trail preserved 
  via session user.
- DO NOT switch to `supabaseAdmin` (would bypass RLS unnecessarily and lose 
  ops user attribution).

PROCESS:
1. View app/admin/actions.ts FULL FILE first (capture line count + function list 
   for diff verification)
2. Verify createServerClient import per V0.14 result; ADD if missing (str_replace 
   at imports block only — bounded edit)
3. Re-view file (str_replace mid-flight stale-context check, V3.7 P8.1)
4. Append the 3 new functions at the END of the file (after the last existing 
   export, before any trailing whitespace/newline)
5. Re-view file again to confirm: no existing function modified, 3 new exports 
   present, file ends cleanly (no orphan brackets, no syntax breaks)

Subagent MUST output the actions.ts edit decisions BEFORE writing:
"=== STEP 5 SERVER ACTIONS DECISIONS ===
- File: app/admin/actions.ts (modify)
- Pre-edit line count: N
- Pre-edit existing exports count: N (list snapshot)
- Imports added: [none / 'createServerClient from @/lib/[path]']
- Functions added (at end of file): getFeedbackForBookingAction, markSurveySmsSentAction, submitOpsFeedbackAction
- Post-edit line count: N + ~70
- Post-edit existing exports count: SAME N (verified via re-view diff)
- Supabase client used: createServerClient for all 3 (RLS-respecting, admin session attributed)"

After this summary: perform the edits. Re-view file after each str_replace.

STEP 6 — Task 8.6 Middleware Update (V3.7 P1.5)

File: `middleware.ts` (modify — minimal additive change)

PRESERVE (V3.7 P1.5): MUST NOT touch existing /admin auth check, existing 
publicPaths array entries, matcher config, any other route handling.

ONLY ADD per V0.6 fork (Step 2 result):

**FORK A — If V0.6 found `publicPaths` array exists:**
ADD `/r/*` and `/api/feedback` entries to the array (or equivalent path patterns 
matching the array's existing format).

**FORK B — If V0.6 found different pattern (no publicPaths array):**
ADD early-return at TOP of `middleware()` function (BEFORE any existing logic), 
per V3 SPEC Task 8.6 code:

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

CRITICAL — Path matching rules:
- `/r/` prefix MUST match all token URLs (e.g., /r/MA-2641-X7K9P2)
- `/api/feedback` MUST match the eventual API route (Batch B Task 8.10)
- The exemption MUST come BEFORE existing auth check (otherwise auth blocks 
  customer feedback flow)
- Existing matcher config MUST remain unchanged

Subagent MUST output the middleware edit decisions BEFORE writing:
"=== STEP 6 MIDDLEWARE DECISIONS ===
- File: middleware.ts (modify)
- V0.6 fork applied: [Fork A — publicPaths array / Fork B — early-return at top]
- Pre-edit middleware function line range: lines N-M
- Edit location: [line N — array entry insertion / line N — function-top early-return]
- Existing /admin auth check preserved at: line N+
- Existing publicPaths entries preserved (Fork A only): [list]
- matcher config preserved at: line N
- Post-edit byte diff: +N bytes (additive only)"

After this summary: perform the edit. Re-view file after edit to verify.

STEP 7 — Reviewer (V3.7 P4.4 Sub-Batch A2 active items — 8 items)

Invoke @reviewer with:

"Spec: SPEC.md (V3) + PROTECTIONS.md (V3.7) + A1-HANDOFF.md (predecessor context)
Sub-Batch: A2 (Foundation continuation — Tasks 8.3 + 8.5 + 8.6 only)
Working branch: feature/feedback-batch-a2
Backup branch: backup/feedback-batch-a2-pre-{TIMESTAMP}
Tasks completed:
- 8.3 (lib/sms-templates.ts: appended renderSurveySMS)
- 8.5 (app/admin/actions.ts: appended 3 new exports)
- 8.6 (middleware.ts: added /r/* + /api/feedback exemption per V0.6 fork)
Unit test passed: V3 line 1665 (renderSurveySMS exact V4 text — 6 fragment checks)

Per SCOPE OVERRIDE NOTE in original prompt:
- V3.7 P4.4 Batch A total ACTIVE = 9 items (1, 2, 3, 6, 7, 10, 11, 12, 13)
- A1 already PASSED Item 12 (migration applied)
- A2 ACTIVE = 8 items (1, 2, 3, 6, 7, 10, 11, 13)
- Items 4, 5, 8, 9, 9b = N/A (Batch C tasks not in scope here)

Verify P4.4 Sub-Batch A2 ACTIVE items:
- Item 1 Scope: git diff main --name-only matches ONLY:
  * lib/sms-templates.ts (modified)
  * app/admin/actions.ts (modified)
  * middleware.ts (modified)
- Item 2 Deletions: git diff main --stat shows zero deletions in modified files 
  (all changes additive — append-only for sms-templates and actions, 
  early-return-prepend or array-add for middleware)
- Item 3 PRESERVE Task 8.3 (V3.7 P1.3): renderWorkerSMS + renderCustomerSMS 
  functions byte-identical pre/post; constants unchanged
- Item 6 PRESERVE Task 8.5 (V3.7 P1.4b): all existing functions in actions.ts 
  byte-identical; only 3 new exports + (optional) 1 new import added
- Item 7 PRESERVE Task 8.6 (V3.7 P1.5): existing /admin auth check + 
  publicPaths entries + matcher config byte-identical; only additive change
- Item 10 TypeScript: npx tsc --noEmit exits 0
- Item 11 Build: rm -rf .next && npx next build exits 0
- Item 13 No console.error in changed lines: grep console.error in git diff main

Items 4, 5, 8, 9, 9b are N/A — Batch C tasks not in scope.
Item 12 already passed in A1 (DB migration confirmed live).

Block commit if any of the 8 ACTIVE items fails."

If reviewer fails: fix and re-invoke. Loop until all 8 ACTIVE items pass 
(max 3 iterations). If 3 iterations fail: STOP, report to Collin.

STEP 8 — Commit + Deploy from feature branch (V3.7 P5.2, P5.3, P5.4)

PHASE 1 — Commit:
- Subagent stages 3 files (lib/sms-templates.ts, app/admin/actions.ts, middleware.ts)
- Proposes commit message:
  ```
  feat(feedback): Sub-Batch A2 — SMS template + 3 server actions + middleware exemption
  
  V3.7 P1.3 + P1.4b + P1.5 PRESERVE applied. Foundation continuation.
  
  - lib/sms-templates.ts: appended renderSurveySMS (V3 SPEC lines 759-778 verbatim)
  - app/admin/actions.ts: appended getFeedbackForBookingAction, markSurveySmsSentAction, 
    submitOpsFeedbackAction (V3 SPEC lines 846-915 verbatim, RLS-respecting via 
    createServerClient)
  - middleware.ts: applied V0.6 [Fork A/B] exemption for /r/* + /api/feedback
  
  Reviewer: 8/8 ACTIVE items PASS.
  Self-test: V3 line 1665 (renderSurveySMS 6-fragment template integrity).
  Predecessor: Sub-Batch A1 (commit f025dcf, Apr 27 2026).
  ```
- Wait for "commit" approval
- After approval: git commit

PHASE 2 — Pre-push pause:
- Output `git diff main --stat`
- Wait for "push" approval
- After approval: git push origin feature/feedback-batch-a2

PHASE 3 — Pre-deploy pause:
- Output deploy command
- Wait for "deploy" approval
- After approval:
  ```
  export PATH="/opt/homebrew/opt/node@25/bin:$PATH"
  rm -rf .next
  npx vercel --force
  ```
- Capture preview URL from output (full URL string)

PHASE 4 — Pre-alias pause:
- Output preview URL (FULL captured URL, not placeholder)
- Wait for "alias" approval
- After approval:
  ```
  npx vercel alias [FULL_PREVIEW_URL_INLINE_NOT_PLACEHOLDER] agent.myanants.com
  ```

⚠️ CRITICAL (A1 lesson Apr 27 2026): Subagent MUST output the alias command 
with the FULL captured preview URL inline, NOT as `[new-preview-url]` 
placeholder. A1 ship had a terminal paste error where placeholder was literally 
typed; prevent recurrence by outputting the resolved URL.

STEP 9 — Sub-Batch A2 UAT on alias

Output to Collin:

"=== SUB-BATCH A2 UAT CHECKLIST ===
Please verify on production agent.myanants.com (hard-refresh Cmd+Shift+R first):

⚠️ DO NOT use https://agent.myanants.com root URL for verification — A1 known 
issue #2: root URL returns blank (pre-A1 routing bug, not A2 regression). 
Always use full path /admin/login or /admin/bookings or /r/*.

Browser checks (1-4):
1. https://agent.myanants.com/admin/login → login page renders normally
2. Admin login → /admin/bookings list renders
3. Existing booking detail page open (any booking, e.g., MA-20260424-001) → 
   ALL C2.3 SMS sections intact (Worker SMS Copy + modal, Customer SMS Copy + 
   modal, SMS Templates sidebar), status buttons (Assign/Accept/Reject/Start/
   Complete), Cancel Booking button, breadcrumb, info cards, fee breakdown — 
   visually unchanged vs A1 ship state
4. Existing worker detail page open (any worker, e.g., ခင်မြတ်နိုး) → profile 
   header (avg_rating star bar, Total Shifts, Total Earnings, Streak), Recent 
   Feedback empty state, Shift History, Complaint History — all sections render

Public route check (5):
5. Open https://agent.myanants.com/r/INVALID-TOKEN-FORMAT in browser:
   - Expected: Next.js DEFAULT 404 page renders (NOT '/admin/login' redirect)
   - This is the success indicator: middleware exemption working — the request 
     reached Next.js routing layer instead of being intercepted by auth 
     middleware. The 404 itself is expected because Task 8.7 form page is Batch B 
     (not yet shipped).
   - FAILURE indicator: if URL redirects to /admin/login, middleware exemption 
     NOT working — Task 8.6 broken.

Local terminal checks (6-7):

⚠️ Use `npx tsx -e` NOT `node -e`.

6. SMS template render test (re-run of Step 4 against shipped code):
   ```
   npx tsx -e \"const {renderSurveySMS} = require('./lib/sms-templates'); const out = renderSurveySMS({booking_number: 'MA-2641', worker_name: 'Ma Hlaing', token: 'MA-2641-X7K9P2'}); const checks = [['brand', out.includes('မြန်အံ့ · Since 2017')], ['order', out.includes('Order #MA-2641')], ['emoji', out.includes('🙏')], ['worker', out.includes('Ma Hlaing')], ['url', out.includes('https://agent.myanants.com/r/MA-2641-X7K9P2')], ['time', out.includes('10 စက္ကန့် ကြာပါတယ်')]]; const failed = checks.filter(c => !c[1]).map(c => c[0]); if (failed.length === 0) { console.log('PASS: 6/6 fragments'); } else { console.error('FAIL:', failed); process.exit(1); }\"
   ```
   Expected: PASS: 6/6 fragments

7. Server actions exports check (compile-time only — no DB call):
   ```
   npx tsx -e \"const fs = require('fs'); const src = fs.readFileSync('./app/admin/actions.ts', 'utf8'); const required = ['getFeedbackForBookingAction', 'markSurveySmsSentAction', 'submitOpsFeedbackAction']; const missing = required.filter(fn => !src.includes('export async function ' + fn)); if (missing.length === 0) { console.log('PASS: all 3 actions exported'); } else { console.error('FAIL: missing exports:', missing); process.exit(1); }\"
   ```
   Expected: PASS: all 3 actions exported

If ALL 7 items pass: Sub-Batch A2 alias-stage ship complete. 
Proceed to STEP 10.5 (merge to main).
If any item fails: execute V3.7 P5.7 UAT failure recovery protocol. 
Do NOT proceed to merge.

WAIT for Collin's UAT confirmation."

STEP 10 — Merge to main (post-alias canonical sync)

(Equivalent to A1 STEP 10.5; A2 has fewer total steps so this lands at 
sequential STEP 10. Same merge-after-UAT pattern as A1.)

After UAT confirmation pass on alias:

Output to Collin:
"=== MERGE TO MAIN PROTOCOL ===
UAT passed on alias. agent.myanants.com is now serving feature branch preview.

Now merging feature → main to keep main canonical and prevent next batch's 
'git pull origin main --ff-only' from missing A2 changes.

Commands to run (require Collin approval before each phase):

PHASE 1 — Merge:
1. git checkout main
2. git pull origin main --ff-only  (verify clean — should fast-forward to nothing 
   IF nothing external happened; if external merge already done by Collin via 
   GitHub UI, this becomes 'Already up to date' and Phase 1 is idempotent no-op 
   per A1 lesson)
3. git merge --no-ff feature/feedback-batch-a2 -m 'feat(feedback): Sub-Batch A2 — SMS template + 3 server actions + middleware exemption (V3.7 P1.3 + P1.4b + P1.5 PRESERVE applied)'
4. git push origin main

WAIT for 'merge' approval before running phase 1.

PHASE 2 — Re-deploy from main (alias canonical sync):
5. rm -rf .next
6. npx vercel --force
7. CAPTURE FULL preview URL from output (NOT placeholder)
8. npx vercel alias [FULL_PREVIEW_URL_INLINE] agent.myanants.com

WAIT for 'redeploy' approval before running phase 2.

PHASE 3 — Capture handoff values:
9. git log -1 --format=%H  (capture 40-char SHA on main)
10. Note final preview URL from phase 2

These captured values feed STEP 11 handoff."

After 'merge' approval: execute phase 1 (steps 1-4).

⚠️ A1 LESSON HANDLING (Apr 27 2026): If git merge step 3 reports "Already 
up to date" instead of merging, this means main was already merged externally 
(GitHub UI / manual git from another terminal). Handle as follows:
- Verify main HEAD via `git log -1 --format='%H %s'`
- If commit message matches the proposed message AND author = Collin: 
  intentional external merge, continue Phase 2
- If commit message different OR author unexpected: HARD STOP, report to 
  Collin for investigation
- Do NOT panic-rollback. Phase 1 commands are idempotent.

If git merge conflict: HARD STOP. Working branch has drifted from main 
during the chat — report to Collin for manual resolution.

After phase 1 succeeds: pause. Wait for 'redeploy' approval.

After 'redeploy' approval: execute phase 2 (steps 5-8). Capture URL.

After phase 2 succeeds: execute phase 3 (steps 9-10). Capture SHA.

Final smoke test — Collin verifies:
- agent.myanants.com/admin/login loads (NOT root URL, A1 known issue)
- /r/INVALID-TOKEN-X9 returns 404 (middleware exemption persists post-merge)

If smoke fails: STOP, report. Do NOT proceed to handoff.

STEP 11 — Handoff Output + File Save

After STEP 10 phase 3 completes and final smoke test passes:

PART 1 — Save handoff file (CRITICAL — explicit file save protocol):

Subagent creates file `~/Documents/myanants-agent/.spec/current/feedback-system/A2-HANDOFF.md` 
via the `create_file` tool with the FULL handoff content below.

DO NOT just print to chat — save to disk so Batch B/C chat can `view` it.

PART 2 — Output handoff content (also print to chat for Collin to review):

The handoff file content:

"=== SUB-BATCH A2 HANDOFF ===

PREVIOUS BATCH OUTCOME:
- Batch shipped: Sub-Batch A2 (Foundation continuation: Tasks 8.3 + 8.5 + 8.6)
- Predecessor: Sub-Batch A1 shipped Apr 27, 2026 (main commit f025dcf)
- Production URL alias: agent.myanants.com (alias to [paste-final-preview-url])
- Vercel deployment id: [paste-from-vercel-output]
- Commit SHA on main: [paste-40-char-SHA-from-STEP-10-phase-3]
- Backup branch (preserved): backup/feedback-batch-a2-pre-[TIMESTAMP]
- Working branch: feature/feedback-batch-a2 (merged to main via --no-ff, 
  kept on origin for reference)

CHANGES SHIPPED:
- lib/sms-templates.ts: appended renderSurveySMS function (V3 SPEC lines 759-778 verbatim)
- app/admin/actions.ts: appended 3 new exports (getFeedbackForBookingAction, 
  markSurveySmsSentAction, submitOpsFeedbackAction) at end of file. Imports 
  [unchanged: createServerClient already present per V0.14 / OR: added 
  createServerClient import from @/lib/[path]]
- middleware.ts: applied V0.6 [Fork A array-add / Fork B early-return-top] 
  for /r/* + /api/feedback public exemption

VERIFICATION RESULTS:
- All P4.4 Sub-Batch A2 8 ACTIVE items: PASS (items 1, 2, 3, 6, 7, 10, 11, 13)
- All 7 UAT items (post-alias): PASS
- Post-merge alias smoke test: PASS
- V3 line 1665 SMS template unit test: PASS (6/6 fragments)
- V3 line 1665 post-deploy re-test: PASS (6/6 fragments)
- Existing function preservation verified: renderWorkerSMS, renderCustomerSMS, 
  all actions.ts existing exports, middleware /admin auth check + publicPaths 
  entries + matcher config — all unchanged

V0.x VERIFICATION RESULTS (A2 ROUND):
- V0.1: completeJobDetailAction at line [N], signature (bookingId: string)
- V0.2: all 4 booking fields present (booking_number, service_date, shift, customer_phone)
- V0.6: [Fork A array / Fork B early-return] applied
- V0.7: sms-templates.ts confirmed with renderWorkerSMS + renderCustomerSMS
- V0.9: supabase helpers confirmed at [paths]
- V0.11: customer join pattern [pattern / N/A]
- V0.13: completeJobDetailAction signature stable (matches A1 baseline)
- V0.14: createServerClient from @/lib/[exact-path]; supabaseAdmin from @/lib/[exact-path]
- V0.16: booking_assignments.worker_id confirmed; relation pattern works

PRODUCTION TRAFFIC STATUS (asked at P0.4):
- Real MyanAnts Facebook Page: [connected / test page only]
- Sub-Batch B is SAFE for both (NEW files only, no UI mods)
- Sub-Batch C requires real-page check at P0.4 again (Apr 22 incident pattern 
  for booking detail UI mods)

KNOWN ISSUES (carried forward — same as A1 + A2 additions if any):
1. Test worker cleanup (deferred — pre-A1)
2. Root URL redirect bug (pre-A1, agent.myanants.com root → blank)
3. Pre-existing parallel feedback infra (pre-A1)
4. Pre-existing avg_rating=5.0 on 4 workers (pre-A1)
5. RLS column exposure — **CRITICAL for Batch B**: anon_lookup_booking_by_token 
   policy allows anon to read ALL bookings columns. Batch B Task 8.7 form page 
   .select() MUST restrict to: booking_number, status, service_date, shift, 
   feedback_link_token, feedback_received_at, assignments(is_lead, worker(name)). 
   Do NOT select: total_price, payment_ref, customer_id, cancelled_at, 
   payment_method, customer_phone (the latter is in CUSTOMER table; if needed 
   for ops fallback display, that's a separate project, NOT in form page query)
6. V3 SPEC line 517-518 inaccurate (avg_rating × 20 claim — actual auto-assign 
   uses no rating column)
7. [add A2-specific issues if any, or 'None new']

NEXT BATCH SCOPE OPTIONS:
- Option B (recommended next): Batch B = Public Feedback Form. Tasks 8.7 + 8.8 
  + 8.9 + 8.10. Files: app/r/[token]/page.tsx, FeedbackForm.tsx, StatePages.tsx, 
  app/api/feedback/route.ts. NEW files only — no PRESERVE concerns. Customer-
  facing UI. **Apply RLS column projection mitigation per Known Issue #5.**
  
- Option C: Batch C = Admin UI integration. Tasks 8.4 + 8.11 + 8.12. Modifies 
  existing admin pages — Apr 22 incident pattern applies. Higher risk than B. 
  Recommended AFTER Batch B (so admin page can read+display feedback that form 
  page collects).

Recommended sequence: A1 ✓ → A2 ✓ → B (form) → C (admin UI). C depends on B's 
data flowing through the order_feedback table.

REFERENCE FILES (same paths as A1/A2 chats):
- .spec/current/feedback-system/SPEC.md (V3)
- .spec/current/feedback-system/PROTECTIONS.md (V3.7)
- .spec/current/feedback-system/A1-HANDOFF.md
- .spec/current/feedback-system/A2-HANDOFF.md (this document — saved by Step 11)

PRE-FLIGHT REQUIREMENTS FOR NEXT BATCH:
- Repo state clean (V3.7 P0.1)
- Latest main pulled (A2 merge already on main per STEP 10 — main HEAD = 
  [paste post-A2 SHA])
- Real Messenger page status: [paste from above]

INSTRUCTION TO NEXT CHAT:
Read PROTECTIONS.md (V3.7) FIRST, then SPEC.md (V3), then A1-HANDOFF.md + 
A2-HANDOFF.md for context.
Where conflicts exist, V3.7 PROTECTIONS takes precedence.
Where the next batch prompt's SCOPE OVERRIDE NOTE conflicts with V3.7, 
the prompt takes precedence.
Apply P0 pre-flight, P1 PRESERVE clauses for the relevant tasks only.
Apply P4.4 activation matrix per the next batch's reduced ACTIVE item set:
- Batch B = 5 items (1, 2, 10, 11, 13) per V3.7 P4.4 line 426
- Batch C Task 8.4 = 7 items (1, 2, 4, 5, 10, 11, 13) per V3.7 P4.4 line 427
- Batch C Task 8.11 = 6 items (1, 2, 8, 10, 11, 13) per V3.7 P4.4 line 428
- Batch C Task 8.12 = 7 items (1, 2, 9, 9b, 10, 11, 13) per V3.7 P4.4 line 429
Stop at any P7 condition. Report all checkpoints.

NEXT BATCH PROMPT MUST INCLUDE: SCOPE OVERRIDE NOTE block (same pattern as A1/A2)
declaring the specific tasks shipped and overriding V3.7 P9.1 batch boundaries 
if needed."

After file save + chat output of handoff content:
"=== A2 SHIP COMPLETE ===
Handoff file saved at: .spec/current/feedback-system/A2-HANDOFF.md
Subagent task ends here. Open new Claude Code session for next batch."

Subagent task complete after Step 11 output. Do not start next batch in this chat.

═══════════════════════════════════════════════════════════════════════════
STOP CONDITIONS (V3.7 P7) — apply throughout
═══════════════════════════════════════════════════════════════════════════

- Pre-flight P0.1/P0.4 fails → STOP, wait for Collin
- V0.x verification HARD STOP triggered → STOP, wait
- A1 inherited DB state mismatch (e.g., order_feedback table missing) → STOP, 
  major investigation needed (rollback A1 or re-apply migration)
- Task 8.3 unit test (V3 line 1665) fails → STOP, fix template, retry
- Task 8.5 file edit accidentally modifies existing function → HARD STOP, 
  revert via git checkout, re-attempt with stricter str_replace bounds
- Task 8.6 middleware edit breaks existing /admin auth (UAT item 1 fails) 
  → HARD STOP, revert
- TypeScript errors after 3 fix attempts → STOP, wait
- Next.js build fails after 3 fix attempts → STOP, wait
- Reviewer fails after 3 iterations → STOP, wait
- UAT fails on alias → execute P5.7 recovery, do NOT proceed to merge
- Git merge conflict in STEP 10 phase 1 → STOP, manual resolution
- Mystery merge with mismatched commit message or author → HARD STOP, 
  investigate (vs. matching message + Collin author = intentional external merge, 
  continue per A1 lesson)
- Post-merge alias smoke test fails → STOP, do NOT output handoff
- Network/tool error → STOP, report context

NOTE: P7 "Conflicting decision (V3 vs V3.7)" stop condition does NOT trigger 
on Sub-Batch scope split — the SCOPE OVERRIDE NOTE at top of this prompt 
authorizes the split.

═══════════════════════════════════════════════════════════════════════════
REPORTING REQUIREMENTS
═══════════════════════════════════════════════════════════════════════════

After EACH step (1 through 11):
- Output step number + completion status (PASS/STOP/WAIT)
- If STOP or WAIT: output exact reason and what's needed from Collin
- If PASS: brief summary

MANDATORY OUTPUT BLOCKS (do NOT skip):
- Step 1: P0.4 question + wait for Collin answer
- Step 2: V0.x results capture format block (ALL 9 verifications listed)
- Step 3: SMS template decisions block before file edit
- Step 4: BOTH expected fragments + actual output on FAIL (only output on FAIL, 
  not on PASS)
- Step 5: Server actions decisions block before file edits, post-edit re-view 
  diff confirmation
- Step 6: Middleware decisions block before file edit
- Step 7: Reviewer invocation transcript + verdict
- Step 8: 4 phases (commit, push, deploy, alias) each with explicit pause + 
  approval keyword wait. Alias command MUST use full URL inline (NOT placeholder)
- Step 9: 7 UAT items presented to Collin, then wait for confirmation
- Step 10: 3 phases (merge, redeploy, capture) each with approval wait. Mystery 
  merge handling per A1 lesson
- Step 11: File save (create_file tool) + chat output (handoff content)

Do NOT proceed to next step until current step explicitly passes.
Do NOT batch multiple steps' output. One step at a time.

═══════════════════════════════════════════════════════════════════════════
A1 LESSONS APPLIED (defensive embeddings from A1 ship Apr 27 2026)
═══════════════════════════════════════════════════════════════════════════

1. **npx tsx not node** — A1 Step 6 had this fix; A2 carries forward in 
   Steps 4 + 9 (items 6, 7).

2. **Vercel alias placeholder** — A1 had `[new-preview-url]` literal terminal 
   paste error at Phase 2 redeploy. A2 Steps 8 + 10 explicitly mandate inline 
   full URL output by subagent.

3. **External merge possible** — A1 Phase 1 found main was already merged 
   externally (~1.5h gap). A2 Step 10 phase 1 explicitly handles "Already 
   up-to-date" idempotently:
   - Verify commit message + author match expected → continue
   - Mismatch → HARD STOP, investigate

4. **Self-attestation discipline** — A1 Step 10 UAT had a moment where 
   "PASS — all verified" was almost reported without actually verifying the 
   Supabase Triggers/Indexes. A2 Step 9 UAT must follow the same discipline: 
   actually do the checks, then report. False PASS = false foundation. Reviewer 
   will catch it eventually but at higher cost.

5. **Root URL bug separate from A2** — agent.myanants.com root returns blank 
   (pre-A1 routing bug). All A2 UAT items must use /admin/login or 
   /admin/bookings or /r/* directly, NOT root URL.

6. **Wrong-paste recovery** — During A1 Step 9, an unrelated chat message was 
   accidentally pasted into Claude Code. Subagent correctly halted and asked 
   for clarification rather than acting on ambiguous input. A2 subagent should 
   apply the same discipline: if pasted content is ambiguous or off-topic, halt 
   and ask, do not guess.

7. **Handoff file save** — A1 handoff content was output to chat only; Collin 
   manually saved it. A2 Step 11 explicitly mandates `create_file` tool to save 
   `.spec/current/feedback-system/A2-HANDOFF.md` to disk so the next chat can 
   `view` it directly. Belt-and-suspenders: also print to chat.

═══════════════════════════════════════════════════════════════════════════
START
═══════════════════════════════════════════════════════════════════════════

Begin Step 1 (Pre-flight). Report status. Wait for any approval/answer needed.
