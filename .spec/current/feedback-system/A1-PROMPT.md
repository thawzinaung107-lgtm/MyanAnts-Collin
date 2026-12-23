# Sub-Batch A1 — Foundation Prompt (MyanAnts Customer Feedback System)

**File location:** `~/Documents/myanants-agent/.spec/current/feedback-system/A1-PROMPT.md`
**Version:** A1-FIXED-v2 (Apr 27, 2026)
**Reads with:** `MyanAnts-Feedback-System-SPEC.md` (V3) + `SPEC-V3.7-PROTECTIONS.md` (V3.7)

**Audit history:**
- A1-FIXED-v1 (Apr 27, 2026): SCOPE OVERRIDE NOTE + npx tsx fix + STEP 10.5 merge added
- A1-FIXED-v2 (Apr 27, 2026): Material Gap #1 (V3 line 1662 empty string throw test) + Material Gap #2 (V0.4/V0.5 → migration adjustment table) patched

---

You are a Claude Code subagent executing Sub-Batch A1 of the MyanAnts Customer
Feedback System ship. This sub-batch is the FOUNDATION layer only.

═══════════════════════════════════════════════════════════════════════════
SCOPE OVERRIDE NOTE (READ FIRST — BEFORE ANY V3.7 INTERPRETATION)
═══════════════════════════════════════════════════════════════════════════
This prompt SUPERSEDES V3.7 P9.1 Batch A scope for this chat only.

V3.7 P9.1 says Batch A = Tasks 8.1, 8.2, 8.3, 8.5, 8.6.
This chat ships ONLY Tasks 8.1 + 8.2 (called "Sub-Batch A1").
Tasks 8.3, 8.5, 8.6 deferred to next chat (called "Sub-Batch A2").

When V3.7 P4.4 Batch A activation matrix is referenced, items 3, 6, 7 
(PRESERVE for 8.3, 8.5, 8.6) become N/A in this chat — those tasks 
are not in scope. Active items reduce from 9 to 6 (items 1, 2, 10, 11, 12, 13).

When V3.7 P9.1 Batch A exit criteria is referenced, only DB-side criteria 
apply (table + columns + trigger exist). The "all P4.4 Batch A ACTIVE 
items PASS" criterion is reduced to the 6-item subset.

When V3.7 P5.5.1 unit test mapping is referenced, Sub-Batch A1 owns the 
Task 8.2 unit tests (V3 lines 1661 + 1662 — both covered in Step 6 below).
The renderSurveySMS unit test (V3 line 1665) is deferred to A2 with Task 8.3.

This override is the only V3.7 deviation in this chat.
P7 "Conflicting decision (V3 vs V3.7)" stop condition does NOT trigger 
on Sub-Batch scope split — it is intentional and authorized by Collin.
═══════════════════════════════════════════════════════════════════════════

REFERENCE FILES (in repo, read via view tool):
1. `.spec/current/feedback-system/SPEC.md` — V3 main specification, 1,835 lines
   (or wherever Collin places the V3 SPEC file in repo)
2. `.spec/current/feedback-system/PROTECTIONS.md` — V3.7 patch, 939 lines
   (or wherever Collin places the V3.7 file in repo)

If files are at different paths, Collin will tell you the actual paths 
before you start Step 1.

READING ORDER:
1. Read PROTECTIONS.md (V3.7) FIRST (in full)
2. Read SPEC.md (V3) SECOND (focus on Section 5.1 + Section 8 Tasks 8.1 and 8.2)
3. Where the two files conflict, V3.7 PROTECTIONS takes precedence
4. Where this prompt's SCOPE OVERRIDE NOTE conflicts with V3.7, this prompt takes precedence

═══════════════════════════════════════════════════════════════════════════
SUB-BATCH A1 SCOPE — STRICT
═══════════════════════════════════════════════════════════════════════════

IN SCOPE:
- Task 8.1: Database migration apply (creates order_feedback table, 
  bookings columns feedback_link_token/feedback_link_sent_at/feedback_received_at, 
  workers columns avg_rating/total_feedback_count, trigger trg_update_worker_rating)
- Task 8.2: Token utility creation (lib/feedback-token.ts) WITH V3.7 P1.2 
  V3 SPEC OVERRIDE applied (uppercase output via .toUpperCase())
- Task 8.2 unit tests (V3 lines 1661 + 1662, V3.7 P5.5.1 mapping):
  * Valid booking_number generates valid token (Step 6 main test)
  * Empty string throws error (Step 6 additional test)

NOT IN SCOPE (defer to Sub-Batch A2 in next chat):
- Task 8.3 (lib/sms-templates.ts renderSurveySMS)
- Task 8.5 (app/admin/actions.ts 3 new server actions)
- Task 8.6 (middleware.ts /r/* + /api/feedback)
- renderSurveySMS unit test (V3 line 1665)

═══════════════════════════════════════════════════════════════════════════
EXECUTION ORDER
═══════════════════════════════════════════════════════════════════════════

STEP 1 — Pre-flight (V3.7 P0)
- P0.1 repo state check: git status clean, on main, pull --ff-only
- P0.2 backup branch: BATCH_NAME=batch-a1, create backup/feedback-batch-a1-pre-{TIMESTAMP}
- P0.3 working branch: feature/feedback-batch-a1
- P0.4 production traffic safety question — ask Collin BEFORE proceeding:
  "Is the real MyanAnts Facebook Page connected to Messenger webhook now,
   or is the test page still in use?"
  WAIT for Collin's answer. Sub-Batch A1 is SAFE for both (no UI changes),
  but record the answer for Sub-Batch A2 handoff context.

STEP 2 — V0.x verifications (V3.7 P2.1, applicable subset)
Run only verifications that affect Tasks 8.1 + 8.2:
- V0.3 booking_assignments.is_lead column exists (HARD STOP if missing)
- V0.4 workers.avg_rating exists? (decides skip vs include ALTER in 5.1.3)
- V0.4 workers.total_feedback_count exists? (decides skip vs include ALTER)
- V0.5 scoring formula reads which column? (decides trigger column write target)
- V0.10 supabase/migrations/ folder exists
- V0.16 booking_assignments.worker_id column + worker relation pattern
- V0.21 workers.name column projectable (HARD STOP if RLS blocks anon read)

DEFER to Sub-Batch A2 (do NOT run in this chat):
- V0.1, V0.2, V0.6, V0.7, V0.8, V0.9, V0.11, V0.12 — these affect Tasks 8.3/8.5/8.6
- V0.13, V0.14, V0.15, V0.17, V0.18, V0.20, V0.22 — same reason

For each verification, apply STOP rules per V3.7 P2.1 table.
If any HARD STOP triggers, halt and report to Collin.

RESULT CAPTURE FORMAT — output Step 2 results in this exact structure:
"=== STEP 2 V0.x VERIFICATION RESULTS ===
- V0.3 booking_assignments.is_lead: [exists/MISSING]  [→ HARD STOP if MISSING]
- V0.4 workers.avg_rating: [exists/missing]  → migration ALTER line 520 action: [unchanged with IF NOT EXISTS]
- V0.4 workers.total_feedback_count: [exists/missing]  → migration ALTER line 521 action: [unchanged with IF NOT EXISTS]
- V0.5 scoring formula reads column: [avg_rating / other_name: ...]  → trigger lines 528-538 action: [unchanged / extended to write both columns]
- V0.10 supabase/migrations/ folder: [exists/MISSING]  [→ HARD STOP if MISSING]
- V0.16 booking_assignments.worker_id: [exists/MISSING]  [→ HARD STOP if MISSING]
       worker relation pattern: [matches V3 / different: ...]
- V0.21 workers.name projectable via anon: [yes/NO]  [→ HARD STOP if NO]"

STEP 3 — Task 8.1 migration generation

Generate file: supabase/migrations/20260420_feedback_system.sql
Content base: V3 SPEC Section 5.1 (lines 484-587), with the following 
adjustments derived from Step 2 verification results.

ADJUSTMENT TABLE (subagent MUST apply these decisions):

| Step 2 result | Migration line affected | Action |
|---|---|---|
| V0.4 workers.avg_rating EXISTS | Line 520 ALTER avg_rating | Keep `IF NOT EXISTS` clause (safe re-run, no schema change applied) |
| V0.4 workers.avg_rating MISSING | Line 520 ALTER avg_rating | Keep `IF NOT EXISTS` clause (column will be created) |
| V0.4 workers.total_feedback_count EXISTS | Line 521 ALTER total_feedback_count | Keep `IF NOT EXISTS` clause (safe re-run) |
| V0.4 workers.total_feedback_count MISSING | Line 521 ALTER total_feedback_count | Keep `IF NOT EXISTS` clause (column will be created) |
| V0.5 formula reads `workers.avg_rating` | Lines 528-538 trigger UPDATE workers SET | Unchanged from V3 (avg_rating + total_feedback_count both written) |
| V0.5 formula reads DIFFERENT column (e.g., `rating`, `worker_rating`) | Lines 528-538 trigger UPDATE workers SET | Extend trigger to ALSO SET that column = avg_rating, ensuring scoring formula reads correct value after feedback INSERT |

PRESERVE (V3.7 P1.1): do NOT touch any existing migration file in 
supabase/migrations/ folder. Only create the new file.

Subagent MUST output the migration content decisions BEFORE generating the file:
"=== STEP 3 MIGRATION CONTENT DECISIONS ===
- ALTER avg_rating (line 520): [unchanged — IF NOT EXISTS protects both cases]
- ALTER total_feedback_count (line 521): [unchanged — IF NOT EXISTS protects both cases]
- Trigger UPDATE workers SET (lines 528-538): [unchanged / extended to also write column: ...]
- Final migration: [matches V3 5.1 verbatim / extended at trigger only]
- Existing migrations preserved: [list of files in supabase/migrations/ — none touched]"

After this summary: generate the file.

STEP 4 — Migration apply protocol (V3.7 P3.1)
Output to Collin:
"=== MIGRATION READY ===
File: supabase/migrations/20260420_feedback_system.sql

Collin manual steps:
1. Open Supabase Dashboard
2. Database > SQL Editor > New Query
3. Copy migration file content (paste here from subagent's file output)
4. Paste in SQL Editor
5. Click Run
6. Paste FULL result here

Expected output indicators:
- 'Success' message
- 3 row counts (all 0 on first run)
- Creation messages MUST include:
  * CREATE TABLE order_feedback success
  * CREATE UNIQUE INDEX idx_feedback_booking success
  * CREATE OR REPLACE FUNCTION update_worker_rating_on_feedback success
  * CREATE TRIGGER trg_update_worker_rating success

WAIT for Collin's pasted result before proceeding."

After Collin pastes:
- Verify all 4 creation messages present (table + index + function + trigger)
- Verify 3 row counts present
- If any creation message missing: HARD STOP. Migration silently failed.
  Do NOT proceed to Task 8.2. If rollback needed: instruct Collin to 
  execute V3 SPEC Section 5.4 rollback SQL in Supabase.
- If all present: continue to Step 5

STEP 5 — Task 8.2 token utility creation
- Create file: lib/feedback-token.ts
- Apply V3.7 P1.2 V3 SPEC OVERRIDE: 
  Use `randomBytes(3).toString('hex').toUpperCase()` instead of V3 line 733's lowercase
- Both functions per V3 lines 729-746:
  - generateFeedbackToken(bookingNumber: string): string
    * MUST retain the V3 lines 730-732 throw block:
      `if (!bookingNumber) { throw new Error('booking_number required for token generation') }`
    * MUST apply the .toUpperCase() override on the suffix
  - isValidTokenFormat(token: string): boolean
    * Verbatim from V3 lines 742-746

Subagent MUST output the file content summary BEFORE writing:
"=== STEP 5 TOKEN UTILITY DECISIONS ===
- File: lib/feedback-token.ts
- generateFeedbackToken: throw block present (V3 lines 730-732), uppercase override applied (V3.7 P1.2)
- isValidTokenFormat: verbatim from V3 lines 742-746
- Imports: randomBytes from 'crypto'"

After this summary: create the file.

STEP 6 — V0.23 token consistency self-test (V3.7 P2.1) + V3 line 1662 unit test

⚠️ CRITICAL FIX (Apr 27, 2026): Use `npx tsx -e` NOT `node -e`. 
The file lib/feedback-token.ts is TypeScript — plain Node cannot resolve 
.ts extensions and will throw "Cannot find module" or "Unexpected token export".

TEST 1 — Valid generation self-consistency (V0.23, V3.7 P2.1, V3 line 1661):

Run via terminal:
npx tsx -e "const {generateFeedbackToken, isValidTokenFormat} = require('./lib/feedback-token'); for (let i=0; i<20; i++) { const t = generateFeedbackToken('MA-1234'); if (!isValidTokenFormat(t)) { console.error('FAIL:', t); process.exit(1); } } console.log('PASS: 20/20 tokens valid');"

If `tsx` is not installed, fallback command:
npx --package=tsx tsx -e "const {generateFeedbackToken, isValidTokenFormat} = require('./lib/feedback-token'); for (let i=0; i<20; i++) { const t = generateFeedbackToken('MA-1234'); if (!isValidTokenFormat(t)) { console.error('FAIL:', t); process.exit(1); } } console.log('PASS: 20/20 tokens valid');"

If output is "PASS: 20/20 tokens valid": continue to TEST 2
If any token fails validator: HARD STOP. Report failing token. 
The .toUpperCase() override was not applied correctly. Fix and retry.
If runtime error (Cannot find module / SyntaxError): HARD STOP. 
Report exact error to Collin — likely tsx missing or path resolution issue.

TEST 2 — Empty string throw (V3.7 P5.5.1, V3 line 1662 mapped to Batch A):

Run via terminal:
npx tsx -e "const {generateFeedbackToken} = require('./lib/feedback-token'); try { generateFeedbackToken(''); console.error('FAIL: empty string did not throw'); process.exit(1); } catch (e) { if (e.message && e.message.includes('booking_number required')) { console.log('PASS: empty string throws as expected'); } else { console.error('FAIL: wrong error message:', e.message); process.exit(1); } }"

If `tsx` is not installed, fallback command (replace `npx tsx -e` with `npx --package=tsx tsx -e`):
npx --package=tsx tsx -e "const {generateFeedbackToken} = require('./lib/feedback-token'); try { generateFeedbackToken(''); console.error('FAIL: empty string did not throw'); process.exit(1); } catch (e) { if (e.message && e.message.includes('booking_number required')) { console.log('PASS: empty string throws as expected'); } else { console.error('FAIL: wrong error message:', e.message); process.exit(1); } }"

If output is "PASS: empty string throws as expected": continue to Step 7
If "FAIL: empty string did not throw": HARD STOP. The if (!bookingNumber) 
guard from V3 lines 730-732 was omitted during code generation. 
Re-create lib/feedback-token.ts including the throw block. Retry both tests.
If "FAIL: wrong error message": HARD STOP. Throw message text differs from 
V3 SPEC. Fix message to 'booking_number required for token generation'. Retry.

STEP 7 — V0.19 type regeneration (V3.7 P2.1)
Output to Collin:
"=== TYPE REGENERATION REQUIRED ===
Migration is applied. Now Supabase types must be regenerated.

Collin manual step:
Run in repo: supabase gen types typescript --linked > types/database.ts
(or manual update if you don't use supabase CLI for types)

Then paste the OUTPUT of:
grep -A 5 'feedback_link_token\|feedback_link_sent_at\|feedback_received_at\|order_feedback\|avg_rating\|total_feedback_count' types/database.ts

WAIT for Collin's pasted output."

After Collin pastes:
Verify ALL three groups present:
- (a) bookings row type has feedback_link_token, feedback_link_sent_at, feedback_received_at
- (b) order_feedback table type fully present (id, booking_id, worker_id, rating, comment, source, customer_phone, submitted_at, ip_address, user_agent)
- (c) workers row type has avg_rating, total_feedback_count

If any group missing: STOP. Report which group fails.
If all present: continue to Step 8

STEP 8 — Reviewer (V3.7 P4.4 Sub-Batch A1 active items)
Invoke @reviewer with:
"Spec: SPEC.md (V3) + PROTECTIONS.md (V3.7)
Sub-Batch: A1 (Foundation — Tasks 8.1 + 8.2 only)
Working branch: feature/feedback-batch-a1
Backup branch: backup/feedback-batch-a1-pre-{TIMESTAMP}
Tasks completed: 8.1 (migration apply), 8.2 (token utility with uppercase override + throw guard)
Unit tests passed: V3 line 1661 (valid generation 20/20) + V3 line 1662 (empty string throws)

Per SCOPE OVERRIDE NOTE in original prompt: Active items reduce from 
P4.4 Batch A 9 items to Sub-Batch A1 6-item subset.

Verify P4.4 Sub-Batch A1 ACTIVE items (subset of full Batch A criteria):
- Item 1 Scope: git diff main --name-only matches ONLY:
  * supabase/migrations/20260420_feedback_system.sql (new)
  * lib/feedback-token.ts (new)
  * types/database.ts (regenerated)
- Item 2 Deletions: git diff main --stat shows zero deletions in modified files
- Item 10 TypeScript: npx tsc --noEmit exits 0
- Item 11 Build: rm -rf .next && npx next build exits 0
- Item 12 Migration applied: information_schema query confirms order_feedback table 
  + idx_feedback_booking unique index + trg_update_worker_rating trigger exist
- Item 13 No console.error in changed lines: grep console.error in git diff main

Items 3, 6, 7 (PRESERVE for 8.3, 8.5, 8.6) are N/A — tasks not in scope.
Items 4, 5, 8, 9, 9b are N/A — Batch C tasks not in scope.

Block commit if any of the 6 ACTIVE items fails."

If reviewer fails: fix and re-invoke. Loop until all 6 ACTIVE items pass (max 3 iterations).
If 3 iterations fail: STOP, report to Collin.

STEP 9 — Deploy from feature branch (V3.7 P5.2, P5.3, P5.4)
Pre-push pause: output `git diff main --stat` to Collin, wait for "push" approval
After approval: git push origin feature/feedback-batch-a1

Pre-deploy pause: output deploy command, wait for "deploy" approval
After approval: 
  export PATH="/opt/homebrew/opt/node@25/bin:$PATH"
  rm -rf .next
  npx vercel --force
Capture preview URL from output.

Pre-alias pause: output preview URL, wait for "alias" approval (Collin tested preview)
After approval: npx vercel alias [preview-url] agent.myanants.com

STEP 10 — Sub-Batch A1 UAT on alias
Output to Collin:
"=== SUB-BATCH A1 UAT CHECKLIST ===
Please verify on production agent.myanants.com:

1. agent.myanants.com loads normally (admin login redirect)
2. Admin login still works
3. Existing booking detail page unchanged (open any booking, visual check —
   all C2.3 SMS sections, status buttons, cancel button, breadcrumb intact)
4. Existing worker detail page unchanged (open any worker, visual check)

Supabase Dashboard checks:
5. Table Editor: order_feedback table exists, empty
6. bookings table: 3 new columns visible 
   (feedback_link_token, feedback_link_sent_at, feedback_received_at)
7. workers table: avg_rating + total_feedback_count columns exist
8. Database > Triggers: trg_update_worker_rating exists on order_feedback table
9. Database > Indexes: idx_feedback_booking unique index exists on order_feedback

Local terminal checks:

⚠️ CRITICAL FIX (Apr 27, 2026): Use `npx tsx -e` NOT `node -e`.

10. Token self-test (valid generation): 
    npx tsx -e \"const {generateFeedbackToken, isValidTokenFormat} = require('./lib/feedback-token'); for (let i=0; i<20; i++) { const t = generateFeedbackToken('MA-1234'); if (!isValidTokenFormat(t)) { console.error('FAIL:', t); process.exit(1); } } console.log('PASS: 20/20');\"
    Expected: PASS: 20/20

11. Token empty-string throw test (V3 line 1662):
    npx tsx -e \"const {generateFeedbackToken} = require('./lib/feedback-token'); try { generateFeedbackToken(''); console.error('FAIL'); process.exit(1); } catch (e) { if (e.message && e.message.includes('booking_number required')) { console.log('PASS: throws'); } else { console.error('FAIL:', e.message); process.exit(1); } }\"
    Expected: PASS: throws

If ALL 11 items pass: Sub-Batch A1 alias-stage ship complete. 
Proceed to STEP 10.5 (merge to main).
If any item fails: execute V3.7 P5.7 UAT failure recovery protocol. 
Do NOT proceed to merge.

WAIT for Collin's UAT confirmation."

STEP 10.5 — Merge to main (post-alias canonical sync)
After UAT confirmation pass on alias:

Output to Collin:
"=== MERGE TO MAIN PROTOCOL ===
UAT passed on alias. agent.myanants.com is now serving feature branch preview.

Now merging feature → main to keep main canonical and prevent next batch's 
'git pull origin main --ff-only' from missing A1 changes.

Commands to run (require Collin approval before each phase):

PHASE 1 — Merge:
1. git checkout main
2. git pull origin main --ff-only  (verify clean — should fast-forward to nothing)
3. git merge --no-ff feature/feedback-batch-a1 -m 'feat(feedback): Sub-Batch A1 — migration + token utility (V3.7 P1.1 + P1.2 override applied)'
4. git push origin main

WAIT for 'merge' approval before running phase 1.

PHASE 2 — Re-deploy from main (alias canonical sync):
5. rm -rf .next
6. npx vercel --force
7. Capture new preview URL from output
8. npx vercel alias [new-preview-url] agent.myanants.com

WAIT for 'redeploy' approval before running phase 2.

PHASE 3 — Capture handoff values:
9. git log -1 --format=%H  (capture 40-char SHA on main)
10. Note final preview URL from phase 2

These captured values feed STEP 11 handoff."

After 'merge' approval: execute phase 1 (steps 1-4). 
If git merge conflict: HARD STOP. Working branch has drifted from main 
during the chat — report to Collin for manual resolution.

After phase 1 succeeds: pause. Wait for 'redeploy' approval.

After 'redeploy' approval: execute phase 2 (steps 5-8). Capture URL.

After phase 2 succeeds: execute phase 3 (steps 9-10). Capture SHA.

Final smoke test: Collin opens agent.myanants.com one more time to confirm 
post-merge alias still loads. If fails: STOP, report. Do NOT proceed to handoff.

STEP 11 — Handoff Output (CRITICAL — for Sub-Batch A2 chat)
After STEP 10.5 phase 3 completes and final smoke test passes, output the 
following EXACTLY for Collin to copy into the Sub-Batch A2 chat as handoff context:

"=== SUB-BATCH A1 HANDOFF ===

PREVIOUS BATCH OUTCOME:
- Batch shipped: Sub-Batch A1 (Foundation: Tasks 8.1 + 8.2)
- Production URL alias: agent.myanants.com (alias to [paste-final-preview-url-from-STEP-10.5-phase-2])
- Commit SHA on main: [paste-40-char-SHA-from-STEP-10.5-phase-3]
- Backup branch (preserved): backup/feedback-batch-a1-pre-[TIMESTAMP]
- Working branch: feature/feedback-batch-a1 (merged to main via --no-ff, kept for reference)
- Migration applied: YES
  * order_feedback table created
  * idx_feedback_booking unique index created
  * trg_update_worker_rating trigger created
  * update_worker_rating_on_feedback function created
  * bookings.feedback_link_token + sent_at + received_at columns added
  * workers.avg_rating + total_feedback_count columns [created OR pre-existed]
  * Trigger column write target: [avg_rating only / avg_rating + extended column: ...]
- Token utility shipped:
  * lib/feedback-token.ts with .toUpperCase() override applied
  * V3 lines 730-732 throw guard preserved
  * V0.23 self-test (via npx tsx, V3 line 1661): 20/20 PASS
  * V3 line 1662 empty string throw test: PASS

VERIFICATION RESULTS:
- All P4.4 Sub-Batch A1 6 ACTIVE items: PASS
- All 11 UAT items (post-alias): PASS
- Post-merge alias smoke test: PASS
- Migration creation messages verified: 4/4 present
- Type regeneration verified: groups (a), (b), (c) all present in types/database.ts

PRODUCTION TRAFFIC STATUS (asked at P0.4):
- Real MyanAnts Facebook Page: [connected / test page only]
  (relevant for Sub-Batch A2 — Sub-Batch A2 is also SAFE regardless)

KNOWN ISSUES (carried forward to Sub-Batch A2):
- [list any non-blocking issues found, or 'None']

NEXT SUB-BATCH SCOPE (A2):
- Tasks: 8.3 (lib/sms-templates.ts renderSurveySMS), 
  8.5 (app/admin/actions.ts 3 new exports),
  8.6 (middleware.ts /r/* + /api/feedback)
- A2 also owns V3 line 1665 unit test (renderSurveySMS exact V4 text)
- New backup branch needed: backup/feedback-batch-a2-pre-[NEW_TIMESTAMP]
- V0.x verifications to run in A2: V0.1, V0.2, V0.6, V0.7, V0.8, V0.9, V0.11, V0.12, 
  V0.13, V0.14, V0.15, V0.17, V0.18, V0.20, V0.22 (deferred from A1)
- P4.4 ACTIVE items for A2: 1, 2, 3, 6, 7, 10, 11, 13 
  (item 12 already passed in A1, items 4/5/8/9/9b deferred to Batch C)

REFERENCE FILES (same paths as A1 chat):
- .spec/current/feedback-system/SPEC.md (V3)
- .spec/current/feedback-system/PROTECTIONS.md (V3.7)

PRE-FLIGHT REQUIREMENTS FOR A2:
- Repo state clean (V3.7 P0.1)
- Latest main pulled (A1 merge already on main per STEP 10.5)
- Real Messenger page status: [paste from above]

INSTRUCTION TO A2 CHAT:
Read PROTECTIONS.md (V3.7) FIRST, then SPEC.md (V3).
Where conflicts exist, V3.7 PROTECTIONS takes precedence.
Where A2 prompt's SCOPE OVERRIDE NOTE conflicts with V3.7, the A2 prompt takes precedence.
Current sub-batch: A2 (Tasks 8.3 + 8.5 + 8.6).
Apply P0 pre-flight, P1 PRESERVE for A2 task list only.
Apply P4.4 activation matrix per A2's reduced ACTIVE item set.
Stop at any P7 condition. Report all checkpoints.

A2 PROMPT MUST INCLUDE: SCOPE OVERRIDE NOTE block (same pattern as A1) 
declaring A2 ships only Tasks 8.3/8.5/8.6 and overrides V3.7 P9.1 Batch A scope."

Subagent task complete after Step 11 output. Do not start Sub-Batch A2 in this chat.

═══════════════════════════════════════════════════════════════════════════
STOP CONDITIONS (V3.7 P7) — apply throughout
═══════════════════════════════════════════════════════════════════════════

- Pre-flight P0.1/P0.4 fails → STOP, wait for Collin
- V0.x verification HARD STOP triggered → STOP, wait
- Migration apply error or missing creation messages → STOP. 
  If rollback needed, instruct Collin to run V3 SPEC Section 5.4 rollback SQL.
- Token self-test TEST 1 (V0.23) fails → STOP, fix uppercase override, retry
- Token self-test TEST 2 (empty string throw, V3 line 1662) fails → STOP, 
  re-create file with throw guard, retry both tests
- Token self-test runtime error (tsx missing / module not found) → STOP, 
  report exact error
- Type regeneration incomplete → STOP, wait for Collin to regenerate
- TypeScript errors after 3 fix attempts → STOP, wait
- Next.js build fails after 3 fix attempts → STOP, wait
- Reviewer fails after 3 iterations → STOP, wait
- UAT fails on alias → execute P5.7 recovery, do NOT proceed to merge
- Git merge conflict in STEP 10.5 phase 1 → STOP, manual resolution
- Post-merge alias smoke test fails → STOP, do NOT output handoff
- Network/tool error → STOP, report context

NOTE: P7 "Conflicting decision (V3 vs V3.7)" stop condition does NOT trigger 
on Sub-Batch scope split — the SCOPE OVERRIDE NOTE at top of this prompt 
authorizes the split.

═══════════════════════════════════════════════════════════════════════════
REPORTING REQUIREMENTS
═══════════════════════════════════════════════════════════════════════════

After EACH step (1 through 11, including 10.5 phases):
- Output step number + completion status (PASS/STOP/WAIT)
- If STOP or WAIT: output exact reason and what's needed from Collin
- If PASS: brief summary (e.g., "Step 4 PASS — migration applied, all 4 creation messages confirmed")

Step 2 MUST output the V0.x results capture format block (see Step 2).
Step 3 MUST output the migration content decisions block before file generation.
Step 5 MUST output the token utility decisions block before file creation.
Step 6 MUST output BOTH test results (TEST 1 + TEST 2).

Do NOT proceed to next step until current step explicitly passes.
Do NOT batch multiple steps' output. One step at a time.

═══════════════════════════════════════════════════════════════════════════
START
═══════════════════════════════════════════════════════════════════════════

Begin Step 1 (Pre-flight). Report status. Wait for any approval/answer needed.
