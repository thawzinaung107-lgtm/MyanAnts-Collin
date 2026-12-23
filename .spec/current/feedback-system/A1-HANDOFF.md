# Sub-Batch A1 Handoff Document

**Version:** A1-HANDOFF v2 (Apr 27, 2026, ~15:30)
**Source:** Sub-Batch A1 Step 11 handoff output (Claude Code subagent, MyanAnts repo) + Claude Chat audit Apr 27, 2026
**Purpose:** Provide A2 / Batch B / Batch C chats with full A1 ship context, lessons, and pre-flight inputs

**Audit history:**
- v1 (Apr 27, 2026): Initial draft from Subagent Step 11 output
- v2 (Apr 27, 2026): Full audit. 10 findings addressed (7 material gaps + 3 improvements). Added A1 LESSONS LEARNED section (7 lessons), pre-existing ESLint warnings note, Sub-Batch architecture decision rationale, Path B types/database.ts decision rationale, V0.x split (verified vs to-run), Known Issues re-ordered by severity, Mystery merge decision tree.

---

## SECTION 1 — PREVIOUS BATCH OUTCOME

- **Batch shipped:** Sub-Batch A1 (Foundation: Tasks 8.1 + 8.2)
- **Ship date:** Apr 27, 2026 (~12:00 to ~15:00 ICT)
- **Production URL alias:** agent.myanants.com → `https://myanants-agent-fa12clb87-collins-projects-fffe788d.vercel.app`
- **Vercel deployment id:** `dpl_7pjNEoZ86mTqWvFWeUditxLRt5Yo`
- **Commit SHA on main:** `f025dcf8c236e6e53f481f8d9885b844c2fd9d98`
- **Backup branch (preserved on origin):** `backup/feedback-batch-a1-pre-20260427-085009`
- **Working branch:** `feature/feedback-batch-a1` (merged to main via `--no-ff` merge commit `f025dcf`, kept on origin for reference; feature tip = `354440b`)

### Files modified by A1 (3 total, 158 insertions, 0 deletions)

1. `supabase/migrations/20260420_feedback_system.sql` (NEW, 109 lines)
2. `lib/feedback-token.ts` (NEW, 29 lines)
3. `types/database.ts` (modified, +20 lines additive)

### DB schema applied (Apr 27, 2026 via Supabase Dashboard SQL Editor)

- `order_feedback` table created
- `idx_feedback_booking` UNIQUE index created (on `booking_id`)
- `idx_feedback_worker_submitted` index created (on `worker_id, submitted_at DESC`)
- `trg_update_worker_rating` trigger created (AFTER INSERT on order_feedback, ROW level, enabled=true)
- `update_worker_rating_on_feedback()` function created
- `bookings.feedback_link_token` + `bookings.feedback_link_sent_at` + `bookings.feedback_received_at` columns added (all nullable text/timestamptz)
- `idx_bookings_feedback_token` partial UNIQUE index added (WHERE feedback_link_token IS NOT NULL)
- `workers.avg_rating` column: PRE-EXISTED via Supabase Dashboard (4 workers had value 5.0 — see Known Issues #4); IF NOT EXISTS protected re-run on migration
- `workers.total_feedback_count` column: created (NULL on all pre-A1 rows; trigger writes on first feedback INSERT)
- 3 RLS policies: `anyone_insert_feedback` (anon+auth INSERT WITH CHECK true), `authenticated_read_feedback` (authenticated SELECT), `anon_lookup_booking_by_token` (anon SELECT bookings WHERE feedback_link_token matches)
- Trigger column write target: `avg_rating` + `total_feedback_count` (V3 SPEC verbatim, NO extension applied — V0.5 found scoring formula reads no rating column; trigger output is consumed by display surfaces only: app/admin/workers/[id], app/admin/payroll, app/admin/feedback)

### Token utility shipped

- `lib/feedback-token.ts` created with V3.7 P1.2 `.toUpperCase()` override applied at line 16: `randomBytes(3).toString('hex').toUpperCase()`
- V3 lines 730-732 throw guard preserved: `if (!bookingNumber) throw new Error('booking_number required for token generation')`
- `isValidTokenFormat` regex `/^[A-Z0-9-]+$/` verbatim from V3 line 745
- V0.23 self-test (via `npx tsx`, V3 line 1661 mapping): 20/20 PASS
- V3 line 1662 empty-string throw test: PASS

---

## SECTION 2 — A1 LESSONS LEARNED (NEW, top-level)

These 7 lessons emerged from real incidents during the A1 ship (Apr 27, 2026). All A2 / Batch B / Batch C subagents must apply these defensively.

### Lesson 1: `npx tsx` not `node -e` for TypeScript file resolution

**Incident:** A1 Step 6 unit test originally used `node -e` per V3.7 P2.1 V0.23 spec. `node` could not resolve `.ts` extensions; test failed with module-not-found error.

**Fix applied:** Replaced with `npx tsx -e` (TypeScript-aware execution).

**Defensive embedding:** Any inline TypeScript test in A2/B/C must use `npx tsx -e`, never `node -e`.

### Lesson 2: Vercel alias placeholder paste error

**Incident:** A1 Step 9.5 Phase 2 redeploy → alias step. Subagent output the alias command with literal `[new-preview-url]` placeholder text. Collin pasted into terminal as-is, causing zsh error: `zsh: no matches found: [new-preview-url]`.

**Fix applied:** Subagent must capture the FULL preview URL from `npx vercel --force` output and substitute it inline in the alias command before showing to Collin.

**Defensive embedding:** A2 prompt Steps 8 + 10 explicitly mandate inline full URL output, no placeholder.

### Lesson 3: External merge detection (idempotent no-op)

**Incident:** A1 Step 10.5 Phase 1 merge. When Subagent ran `git merge --no-ff feature/feedback-batch-a1`, output reported "Already up to date". Investigation showed `main` was already at the merge commit `f025dcf` with the exact commit message Subagent had proposed, authored by Collin ~1.5h earlier. Most likely Collin merged externally via GitHub UI / different terminal during the chat.

**Resolution:** Subagent treated as idempotent no-op, captured the SHA, continued to Phase 2. Did NOT panic-rollback.

**Defensive decision tree (apply to A2/B/C external merge detection):**
- If `git log -1` shows expected message + Collin author → intentional external merge, continue
- If commit message different OR author unexpected → HARD STOP, report to Collin for investigation
- Never panic-rollback or `git reset --hard` on detection of unexpected `Already up to date`

### Lesson 4: Self-attestation discipline failure

**Incident:** A1 Step 10 UAT. After 9 prior steps passed, Collin pasted "UAT PASS — all 11 items verified" into Claude Chat without actually running the 3 critical verifications (booking detail page check, Supabase Triggers, Supabase Indexes). Claude Chat caught the false attestation, sent Collin back to do real verification (which then PASSED with screenshots).

**Resolution:** False UAT PASS detected before merge. Real UAT verified via screenshots.

**Defensive embedding:** A2/B/C UAT must follow the same discipline: actually run each check, then report. False PASS at UAT stage = false foundation downstream.

### Lesson 5: Root URL bug discovered (pre-A1, separate ticket)

**Incident:** A1 final smoke test on agent.myanants.com root URL returned blank page. Investigation showed this exists on BOTH old prod deployment AND new fa12clb87 deployment — pre-A1 routing bug, not A1 regression.

**Resolution:** Logged in Known Issues #2. All A1 UAT subsequently used full paths (/admin/login, /admin/bookings) NOT root URL.

**Defensive embedding:** A2/B/C UAT must use full paths. Root URL bug is OUT OF SCOPE for feedback system batches; separate investigation required.

### Lesson 6: Wrong-paste recovery (halt + ask)

**Incident:** During A1 Step 9 (UAT phase), Collin accidentally pasted unrelated content ("Q1-C scheduling May 8/15-20") into Claude Code Subagent session. Subagent could have acted on ambiguous input but instead halted, presented 4 interpretation options, and asked for clarification.

**Resolution:** Subagent did not act on ambiguity. Collin recovered with explicit "Ignore previous, resume Step 9".

**Defensive embedding:** A2/B/C subagents must apply same discipline: ambiguous or off-topic input → halt and ask, do not guess.

### Lesson 7: Handoff file save discipline

**Incident:** A1 Step 11 handoff content was output to chat only. Collin had to manually save the content to `.spec/current/feedback-system/A1-HANDOFF.md`. This handoff file (the one you are reading) was rebuilt later by Claude Chat audit because the original chat-only output was easy to lose.

**Resolution:** A1-HANDOFF.md file rebuilt and audited.

**Defensive embedding:** A2 Step 11 explicitly mandates `create_file` tool to save `A2-HANDOFF.md` to disk. Belt-and-suspenders: also print to chat.

---

## SECTION 3 — VERIFICATION RESULTS

### P4.4 Sub-Batch A1 — 6/6 ACTIVE items PASS

ACTIVE items (per Sub-Batch A1 scope override — Tasks 8.1 + 8.2 NEW files only):
- Item 1 Scope: PASS — only 3 files modified (migration + token utility + types)
- Item 2 Deletions: PASS — 0 deletions, 158 additions (all additive)
- Item 10 TypeScript: PASS — `npx tsc --noEmit` exit 0
- Item 11 Build: PASS — `npx next build` clean (with 2 pre-existing ESLint warnings — see Section 5)
- Item 12 Migration applied: PASS — Supabase Dashboard SQL Editor confirmed all objects created
- Item 13 No console.error: PASS — grep clean

N/A items in A1 scope:
- Items 3, 6, 7 (PRESERVE 8.3/8.5/8.6): N/A — Tasks 8.3/8.5/8.6 are Sub-Batch A2 scope, not touched in A1
- Items 4, 5 (PRESERVE 8.4): N/A — Task 8.4 is Batch C scope
- Items 8, 9, 9b (PRESERVE 8.11/8.12): N/A — Batch C scope

### Reviewer 5/5 defensive checks PASS

- P1.1 PRESERVE: A1 added new files, no existing files altered beyond additive types/database.ts edit
- P1.2 override: V3.7 P1.2 `.toUpperCase()` applied correctly at line 16 of lib/feedback-token.ts
- Types additive-only: types/database.ts +20 lines, no existing type renamed or removed
- Migration matches V3 SPEC §5.1: all required objects created with V3 spec content
- No naming collision: order_feedback table coexists with pre-existing `feedback` and `worker_feedback` tables (different names)

### Reviewer verdict: RECOMMEND MERGE

### UAT 11/11 PASS (post-alias)

UAT items 1-4 (browser checks): admin login, dashboard, booking detail page (with all C2.3 SMS sections intact), worker detail page — all PASS via screenshots
UAT items 5-7 (Supabase Dashboard): order_feedback table empty, bookings 3 new columns visible, workers 2 columns visible — all PASS via Step 4 migration verify SELECT (feedback_count=0, bookings_with_token=0, workers_with_rating=4)
UAT items 8-9 (Supabase Triggers + Indexes): trg_update_worker_rating trigger visible (AFTER INSERT, ROW, enabled), idx_feedback_booking unique index visible — both PASS via screenshots
UAT items 10-11 (terminal token tests): 20/20 valid, empty string throws — both PASS in Step 6

### Post-merge alias smoke test: PASS

Tested via /admin/login (renders) and /admin/bookings (logged-in dashboard renders). Note: agent.myanants.com root URL returns blank — pre-A1 bug, see Known Issues #2.

### External execution observation

Phase 1 merge + Phase 2 redeploy/re-alias both executed externally by Collin during the chat (not by Claude Code subagent). Subagent's planned commands and Collin's actual external execution produced byte-identical results. Merge SHA `f025dcf` matches Subagent's proposed commit message exactly.

---

## SECTION 4 — V0.x VERIFICATION STATUS (split: verified vs to-run)

### V0.x VERIFIED IN A1 (do NOT re-verify in A2 / Batch B / Batch C)

- **V0.3** `booking_assignments.is_lead`: EXISTS (init migration line 112)
- **V0.4** `workers.avg_rating`: present in types + populated on 4 rows pre-A1
- **V0.4** `workers.total_feedback_count`: created in A1 migration
- **V0.5** scoring formula: reads NO rating column (V3 SPEC line 517-518 inaccurate); trigger writes display-only fields. See Known Issues #7.
- **V0.10** supabase/migrations/ folder: exists (8 prior + new feedback migration)
- **V0.16** worker relation pattern: matches V3 (`worker:workers(name)` confirmed at app/review/[order]/actions.ts:15 and app/admin/actions.ts:594) — note: A2 will re-verify with broader query for booking_assignments.worker_id projection
- **V0.21** `workers.name` projection: works via `supabaseAdmin` (service role bypasses RLS); anon read NOT available — A2/B must use `supabaseAdmin` for any /r/* worker projection (relevant for Batch B form page Task 8.7)
- **V0.23** token generator/validator self-consistency: 20/20 PASS

### V0.x TO RUN IN A2 (per A2-PROMPT.md Step 2)

- **V0.1** `completeJobDetailAction` exists at line ~683 of app/admin/actions.ts (signature stability check; A2 does not modify this function but Task 8.5 reuses its booking_assignments query pattern)
- **V0.2** 4 booking template fields (`booking_number`, `service_date`, `shift`, `customer_phone`) in types/database.ts
- **V0.6** middleware.ts publicPaths pattern (Fork A array-add or Fork B early-return)
- **V0.7** lib/sms-templates.ts has `renderWorkerSMS` + `renderCustomerSMS` (existing C2.3)
- **V0.9** Supabase client helper FILES (lib/supabase-auth.ts, lib/supabase.ts)
- **V0.11** customer name/phone source pattern (capture only, not strictly needed for A2)
- **V0.13** `completeJobDetailAction` signature stability via grep (NEW for A2 — needed because Task 8.5 `submitOpsFeedbackAction` reuses the booking_assignments(is_lead, worker_id) query pattern)
- **V0.14** `createServerClient` exact export path + `supabaseAdmin` exact export path (NEW for A2 — needed for Task 8.5 imports)
- **V0.16** booking_assignments.worker_id column + nested relation pattern (NEW for A2 — used by Task 8.5 query at V3 SPEC line 891)

### V0.x DEFERRED to Batch B / Batch C

- V0.8, V0.12, V0.15, V0.17, V0.18, V0.19, V0.20, V0.22 — see V3.7 P2.1 mapping for which batch needs which

---

## SECTION 5 — CTO AUDIT SNAPSHOT + DECISIONS LOCKED

### Pre-A1 workers with avg_rating = 5.0 (4 rows confirmed via Step 4 migration verify SELECT)

| Worker UUID | Name | Township | Note |
|-------------|------|----------|------|
| `7d19d4a3-4a29-45c0-8773-6c39f6dce23b` | သီတာဝင်း | Kamayut | Real worker |
| `c0cc589a-abfc-43a8-b91c-41df0ff38141` | Test | (null) | **Test worker, defer cleanup** |
| `33f58677-7a4f-484e-8263-c96a65d030a7` | မေဇင် | Yankin | Real worker |
| `8e427c1e-cb23-440d-bbb2-3e7e67d3352b` | ခင်မြတ်နိုး | Hlaing | Real worker (used in UAT screenshots) |

All 4 workers have `total_feedback_count = 0` (column created NULL by A1 migration).

### Decisions locked at A1 ship

1. **Pre-existing avg_rating values** will be auto-overwritten when real customer feedback arrives via the `trg_update_worker_rating` trigger. No manual reset. Accepted by Collin during Step 4.
2. **Test worker cleanup deferred** to post-A1 standalone task. Logged in Known Issues #1.
3. **Sub-Batch architecture override** authorized by Collin: V3.7 P9.1 Batch A originally = 5 tasks (8.1, 8.2, 8.3, 8.5, 8.6). Sub-Batch A1 ships only 8.1 + 8.2; Sub-Batch A2 ships 8.3 + 8.5 + 8.6. Task 8.4 deferred to Batch C (Apr 22 incident pattern + P1.4a coordination with Task 8.11/8.12). This split is intentional, not a bug.
4. **types/database.ts Path B chosen** (manual edit, not Supabase CLI auto-regen). Reason: project does not have `supabase` CLI linked to remote project (`supabase gen types typescript --linked` requires `supabase link` to be configured first). Project history shows hand-crafted types pattern. A2/B/C must continue Path B for any types/database.ts edits.
5. **V0.5 SPEC inaccuracy decision**: V3 SPEC line 517-518 claims auto-assign uses `avg_rating × 20`. Verification found this inaccurate (auto-assign.ts:193-225 reads NO rating column). Decision: do NOT extend trigger to write additional columns; trigger output remains display-only. See Known Issues #7.
6. **Smart UAT subset adopted**: A1 UAT had 11 items but 8 were already verified in prior steps (migration verify SELECT, token tests, screenshots). 3 critical items (booking detail page render, Supabase trigger visible, Supabase index visible) were the gates. Total verification time ~5 minutes vs 15-20 if running each item from scratch.

---

## SECTION 6 — PRODUCTION TRAFFIC STATUS

**Asked at P0.4 Pre-flight:**
- **Real MyanAnts Facebook Page connected to Messenger webhook?** NO — test page only as of Apr 27, 2026
- **Sub-Batch A2 safety:** SAFE regardless. Tasks 8.3 + 8.5 + 8.6 are admin-server-only (sms template renderer, server actions, middleware exemption). No customer-facing UI changes.
- **Batch B safety:** SAFE for test page state. Customer-facing UI shipped (Tasks 8.7-8.10) but only triggered via SMS link — no automated flow until real page connected.
- **Batch C safety:** REQUIRES re-asking P0.4 question. Apr 22 incident pattern applies — booking detail UI mods (Task 8.11) + complete action mod (Task 8.4) can affect live customer flow if real page connected.

---

## SECTION 7 — PRE-EXISTING ISSUES (informational, NOT A1-introduced)

### Pre-existing ESLint warnings (Vercel build output)

`app/admin/payroll/PayrollClient.tsx` line 87 — `useMemo` dependency warnings (2 warnings).

**Origin:** Apr 17 timeframe code, predates A1. Not introduced by A1 ship.

**Reviewer impact:** Item 13 (No new console.error/warning) check in A2/B/C reviewer — these 2 warnings will appear in build output but MUST NOT be flagged as new regressions. Reviewer should compare warning count or grep specifically for new occurrences in changed files only.

### Pre-existing root URL redirect bug

`agent.myanants.com` root path `/` returns blank page instead of redirecting to `/admin/login`. Confirmed pre-A1 (existed on both old prod deployment AND new fa12clb87 deployment). All admin routes work directly when accessed by full path. Likely in `app/page.tsx` or `middleware.ts` root handler.

**Out of scope** for A2/B/C feedback system batches. Separate investigation ticket recommended.

**A2/B/C UAT impact:** Always use full paths (/admin/login, /admin/bookings, /r/*) in UAT, never root URL.

---

## SECTION 8 — KNOWN ISSUES (ordered by severity)

### CRITICAL — Batch B form page must mitigate

**Issue #1: RLS column exposure (V3 SPEC verbatim, NOT A1-introduced)**
Reviewer-flagged MEDIUM #2. RLS policy `anon_lookup_booking_by_token` (V3 SPEC line 572-580) restricts ROWS but NOT COLUMNS — anon with valid token can read ALL bookings columns including `total_price`, `payment_ref`, `customer_id`, `cancelled_at`, `payment_method`. The "limited fields" comment at V3 line 571 is aspirational, not enforced by this policy.

**Mitigation required (Batch B Task 8.7 form page):**
- `.select()` MUST restrict to: `booking_number, status, service_date, shift, feedback_link_token, feedback_received_at, assignments(is_lead, worker(name))`
- Do NOT select: `total_price, payment_ref, customer_id, cancelled_at, payment_method, customer_phone`
- (`customer_phone` is in customers table, not bookings — different concern)

A2 has no form page so not directly affected. Batch B prompt MUST embed this mitigation.

### MEDIUM — Tracked, no immediate action

**Issue #2: Pre-existing test worker (deferred cleanup)**
`workers.id = c0cc589a-abfc-43a8-b91c-41df0ff38141` ("Test", null township) — pre-A1 dashboard-created test data with `avg_rating = 5.0`. Not blocking; defer cleanup to post-A1 standalone task.

**Issue #3: Pre-existing parallel feedback infrastructure (informational)**
- Table `feedback` (used by app/review/[order]/actions.ts, app/admin/feedback/actions.ts, app/admin/feedback/page.tsx — uses `order_number` field, no token)
- Table `worker_feedback` (used by app/admin/actions.ts:1465 — has `WorkerFeedback` interface in types/database.ts:104)
- Neither has a creation migration in supabase/migrations/ — both presumably dashboard-created in production DB
- The new `order_feedback` table COEXISTS with these (different name, no naming collision)
- Future cycle may want to consolidate or document the divergence

**Issue #4: Pre-existing avg_rating = 5.0 on 4 workers**
See Section 5 CTO Audit Snapshot. Will be naturally overwritten by trigger on first real feedback INSERT. Accepted per Step 4 decision.

### LOW — Documentation only

**Issue #5: OrderFeedback.submitted_at type asymmetry (informational)**
Reviewer-flagged MEDIUM #1. `OrderFeedback.submitted_at` is non-nullable in Row type but omitted in `InsertOrderFeedback` (via `Omit<OrderFeedback, 'id' | 'submitted_at'>`). Internally consistent — DB DEFAULT NOW() ensures column always populated on SELECT. Just a note that submitted_at is always present after INSERT round-trip.

**Issue #6: V3 SPEC line 517-518 inaccuracy**
V3 SPEC comment claims "workers.avg_rating used by scoring formula (lib/auto-assign.ts: avg_rating × 20)". V0.5 verification found this is INACCURATE for current codebase — auto-assign.ts:193-225 scoring uses only dedicated worker (+100), township match (+30), workload remaining (variable). The trigger writes `avg_rating` purely for display surfaces (workers detail page, payroll, feedback admin pages). No A2/B/C impact, but useful context.

**Issue #7: Mystery merge unresolved attribution**
A1 Step 10.5 Phase 1 detected main was already merged externally (~1.5h before Subagent's merge attempt). Author = Collin, commit message exact match to Subagent's proposed message. Most likely Collin merged via GitHub UI or different terminal during the chat, but Collin did not specifically recall doing so. Treated as intentional external merge per Lesson 3 decision tree. Not a security incident; logged for completeness.

---

## SECTION 9 — NEXT SUB-BATCH SCOPE (A2)

### Tasks (all from V3 SPEC Section 8)

- **Task 8.3** `lib/sms-templates.ts` APPEND `renderSurveySMS` function
  - V3.7 P1.3 PRESERVE: do NOT touch `renderWorkerSMS`, `renderCustomerSMS`, constants, helpers
- **Task 8.5** `app/admin/actions.ts` APPEND 3 new exports
  - `getFeedbackForBookingAction`, `markSurveySmsSentAction`, `submitOpsFeedbackAction`
  - V3.7 P1.4b PRESERVE: do NOT touch any existing function in actions.ts
- **Task 8.6** `middleware.ts` add `/r/*` + `/api/feedback` exemption
  - V3.7 P1.5 PRESERVE: do NOT touch existing /admin auth check, publicPaths entries, matcher

### Test ownership

- A2 owns V3 line 1665 unit test (`renderSurveySMS` exact V4 text comparison to V3 Section 1.1 template)

### Pre-flight requirements for A2

- Repo state clean (V3.7 P0.1) — verify `.spec/` and `docs/` still untracked-but-acceptable; nothing modified by A1 should be uncommitted
- Latest main pulled — main HEAD = `f025dcf8c236e6e53f481f8d9885b844c2fd9d98`
- Real Messenger page status: test page only (SAFE for A2 regardless)
- New backup branch needed at A2 P0.2: `backup/feedback-batch-a2-pre-[NEW_TIMESTAMP]`

### V0.x to run in A2

See Section 4 above ("V0.x TO RUN IN A2"). 9 verifications: V0.1, V0.2, V0.6, V0.7, V0.9, V0.11, V0.13, V0.14, V0.16.

### P4.4 ACTIVE items for A2 reviewer (8 items)

Per V3.7 P4.4 line 425, Batch A total ACTIVE = 9 items (1, 2, 3, 6, 7, 10, 11, 12, 13). A1 already PASSED Item 12 (migration applied). A2 ACTIVE = 8 items: 1 (Scope), 2 (Deletions), 3 (PRESERVE 8.3), 6 (PRESERVE 8.5), 7 (PRESERVE 8.6), 10 (TypeScript), 11 (Build), 13 (no new console.error/warning).

Items 4, 5, 8, 9, 9b are N/A — Batch C scope.

---

## SECTION 10 — REFERENCE FILES

All files at `~/Documents/myanants-agent/.spec/current/feedback-system/`:

- `SPEC.md` — V3 main specification, 1,835 lines
- `PROTECTIONS.md` — V3.7 patch, 939 lines
- `A1-PROMPT.md` — Sub-Batch A1 prompt (predecessor batch, for cross-reference if needed)
- `A1-HANDOFF.md` — this document (Sub-Batch A1 ship outcomes)
- `A2-PROMPT.md` — Sub-Batch A2 prompt (current batch — read after this handoff)

---

## SECTION 11 — INSTRUCTION TO A2 CHAT

1. Read **A1-HANDOFF.md FIRST** (this document — concise A1 outcomes + lessons + Known Issues)
2. Read **PROTECTIONS.md (V3.7) SECOND** (in full)
3. Read **SPEC.md (V3) THIRD** (focus on Section 1.1 V4 SMS template + Section 8 Tasks 8.3, 8.5, 8.6)
4. Read **A2-PROMPT.md FOURTH** (execution plan with embedded A1 lessons, Step 1-11)
5. Begin Step 1 (Pre-flight) per A2-PROMPT.md

### Conflict resolution priority

- A2-PROMPT.md SCOPE OVERRIDE NOTE > V3.7 PROTECTIONS > V3 SPEC
- Where any document conflicts with this A1-HANDOFF, prefer A1-HANDOFF (it captures actual A1 ship reality, not pre-ship plans)

### Reviewer activation

- Apply P4.4 activation matrix per A2's reduced ACTIVE item set (8 items: 1, 2, 3, 6, 7, 10, 11, 13)
- Items 4, 5, 8, 9, 9b are N/A in A2

### Pre-existing warnings handling

- Build will show 2 pre-existing ESLint warnings in `app/admin/payroll/PayrollClient.tsx` line 87 (useMemo deps) — NOT introduced by A1 or A2. Reviewer Item 13 must compare against pre-A1 baseline, not flag these as new.

### Stop conditions

Apply all V3.7 P7 stop conditions. Plus:
- A1 inherited DB state mismatch (e.g., order_feedback table missing) → HARD STOP, A1 rollback required
- External merge with mismatched commit message OR unexpected author → HARD STOP, investigate
- Wrong-paste / off-topic input → halt and ask, do not guess

Report all checkpoints. One step at a time.

---

End of Sub-Batch A1 Handoff Document v2
