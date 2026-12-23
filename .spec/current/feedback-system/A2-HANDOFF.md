# Sub-Batch A2 Handoff Document

**Version:** A2-HANDOFF v1 (Apr 27, 2026, ~18:55 ICT)
**Source:** Sub-Batch A2 Step 11 handoff (Claude Code session, MyanAnts repo, Opus 4.7 1M context)
**Purpose:** Provide Batch B / Batch C chats with full A2 ship context, lessons, decisions, and pre-flight inputs
**Predecessor:** A1-HANDOFF.md v2 (Apr 27, 2026, A1 ship)

---

## SECTION 1 — PREVIOUS BATCH OUTCOME

- **Batch shipped:** Sub-Batch A2 (Foundation continuation: Tasks 8.3 + 8.5 + 8.6)
- **Predecessor ship:** Sub-Batch A1 shipped Apr 27, 2026 (~12:00-15:00 ICT, main commit `f025dcf`)
- **A2 Ship date:** Apr 27, 2026 (~16:00 to ~18:55 ICT, ~3 hours total)
- **Production URL alias:** agent.myanants.com → `https://myanants-agent-lukbi842f-collins-projects-fffe788d.vercel.app`
- **Vercel deployment id:** `dpl_FpQuFBKJvC2W8Mz4ANw6Jpi97Bo8`
- **Inspector URL:** `https://vercel.com/collins-projects-fffe788d/myanants-agent/FpQuFBKJvC2W8Mz4ANw6Jpi97Bo8`
- **Commit SHA on main (40-char):** `f385cd8361cfdcfd5a90a6a2ca4b679b5832858c`
- **Production etag:** `"de99682814caac4927c24aa4dd303f80"` (verified via curl /admin/login)
- **Backup branch (preserved on origin):** `backup/feedback-batch-a2-pre-20260427-154714`
- **Working branch:** `feature/feedback-batch-a2` (merged to main via `--no-ff` merge commit `f385cd8`, kept on origin for reference; feature tip = `df23c7f`)

### Files modified by A2 (3 total, 95 insertions, 1 deletion)

1. `lib/sms-templates.ts` (modified, +26 / -0): `renderOrderFeedbackSMS` appended at L121-141 (V3 SPEC §1.1 V4 template + §8.3 function shape, byte-copied via sed; CTO A2-1 rename applied)
2. `app/admin/actions.ts` (modified, +68 / -0): 3 new server actions appended at L2184 (`getFeedbackForBookingAction`), L2199 (`markSurveySmsSentAction`), L2214 (`submitOpsFeedbackAction`); CTO A2-2 supabaseAdmin override applied 3× + auth.getUser() line deleted
3. `middleware.ts` (modified, +1 / -1): publicPaths array at L33 extended with `/r/` and `/api/feedback` (Fork A array-add per V0.6 result)

### Rollback targets (3-layer defense-in-depth)

| Layer | Deployment URL | Built from | One-command rollback |
|---|---|---|---|
| **A** (current production) | `myanants-agent-lukbi842f-...vercel.app` | main `f385cd8` (A2 main canonical) | n/a (current) |
| **B** (A2 feature-tip rollback) | `myanants-agent-kastjs53c-...vercel.app` | `df23c7f` (A2 feature commit) | `npx vercel alias https://myanants-agent-kastjs53c-collins-projects-fffe788d.vercel.app agent.myanants.com` |
| **C** (A1 baseline rollback) | `myanants-agent-fa12clb87-...vercel.app` | `f025dcf` (A1 ship) | `npx vercel alias https://myanants-agent-fa12clb87-collins-projects-fffe788d.vercel.app agent.myanants.com` |

Plus git-level: revert merge commit `f385cd8` or hard-reset to `backup/feedback-batch-a2-pre-20260427-154714` SHA `f025dcf`.

---

## SECTION 2 — A2 LESSONS LEARNED (NEW, additive to A1's 7 lessons)

These lessons emerged from real incidents and patterns during the A2 ship (Apr 27, 2026). Future Batch B/C subagents must apply them defensively. Numbered continuing from A1 (Lessons 1-7).

### Lesson 8: V0.x verification command incompleteness when SPEC assumes greenfield

**Incident:** A2 Step 2 V0.7 grep was `renderWorkerSMS|renderCustomerSMS` — derived verbatim from V3 SPEC §0.2. The grep PASSED (both functions present), but did NOT detect that `renderSurveySMS` ALREADY EXISTED at lib/sms-templates.ts:99-114 (shipped Apr 20 as part of P0.4 Feedback Survey + host-based middleware merge, commit `5b70550`). Discovery happened only at Step 3 file-edit time when the full file was read.

**Resolution:** CTO Decision A2-1 — rename A2's new function to `renderOrderFeedbackSMS` to avoid collision; preserve pre-existing P0.4 system intact.

**Defensive embedding:** Future batches: when a SPEC says "ADD NEW function/file X", grep for X by name explicitly during V0.x phase, not just for related sibling functions. This catches collision risks BEFORE Step 3 edit time.

**Carry-forward to Batch B/C:** Apply same discipline for any "ADD NEW" item — explicit grep for the new identifier before append.

### Lesson 9: Myanmar Unicode (and any combining-character text) MUST NOT pass through LLM retyping

**Incident:** A2 Step 3 decisions block output had Myanmar text retyped by the LLM into the markdown report. Collin caught two display corruptions: `မြန်အံ့ဝန်ဆောင်ကျမှုကို` (extra က inserted) and `ဝန်ဆောင်ျင်မှုကို` (ျင် instead of correct sequence). These were paste/render artifacts, not bugs in the planned edit.

**Risk identified:** If LLM retypes Myanmar text into Edit tool's `new_string` parameter, the same corruption could land in the actual file (not just display).

**Resolution:** Adopted file-to-file byte-copy pattern via `sed`: extract V3 SPEC §8.3 bytes from `.spec/current/feedback-system/SPEC.md`, apply ASCII-only transforms (`s/renderSurveySMS/renderOrderFeedbackSMS/`), append to `lib/sms-templates.ts`. NO LLM retyping. Verified via byte-level diff against SPEC source: EMPTY output = byte-identical PASS.

**Defensive embedding:** Any future Myanmar Unicode (or combining-character text) edits in Batch B/C MUST use this pattern. See Pattern A2-1 below.

### Pattern A2-1 (NEW, reusable): sed byte-copy + byte-level diff verification

**Pattern:**
1. Extract source bytes from authoritative reference file via `sed -n 'START,ENDp' SOURCE.md`
2. Apply ASCII-only transformations via piped `sed 's/.../.../'` or `sed '/.../d'`
3. Append output to target file via shell redirect
4. **Verify** via byte-level diff: `diff <(sed -n ... | sed transforms) <(sed -n NEW_RANGE TARGET)` — expect EMPTY

**Proven applications:**
- Step 3 (Task 8.3): SPEC §8.3 lines 754-778 + rename transform → `lib/sms-templates.ts` L116-141 — byte-perfect Myanmar Unicode preservation
- Step 5 (Task 8.5): SPEC §8.5 lines 847-914 + 2 transforms → `app/admin/actions.ts` L2181-2247 — byte-perfect ASCII TypeScript with overrides

**Reusability:** Pattern works for both Unicode (Step 3) and ASCII with multi-transform (Step 5). Recommended for any Batch B/C SPEC-verbatim edits requiring overrides or rename.

**Pre-flight micro-checks for Pattern A2-1 use:**
- Boundary verification: confirm SPEC line numbers map to TypeScript content (NOT markdown fences) via `sed -n 'Np' SPEC.md` for each boundary
- Sed mode verification: count occurrences of transform target (`grep -c "pattern"`) — if = 1 use default sed; if ≥ 2 use /g flag
- Trailing-space audit: count any inherited whitespace in source range; document for Reviewer Item 13 baseline

### Lesson 10: Reviewer P4.x literal-text mismatch tolerable when CTO override authorizes

**Observation:** Reviewer Step 7 noted P4.2 Item 3(c) literal text says "Only `renderSurveySMS` added" — actual ship is `renderOrderFeedbackSMS`. Reviewer correctly assessed this as PASS with note "authorized deviation per CTO Decision A2-1".

**Embedding:** Subagents should reference current CTO override list when checking P4.x items; Reviewer should treat documented overrides as authorized modifications, not regressions. Future P4.x items may have similar literal-text drift when CTO scope-overrides are applied — the override list (kept in HANDOFF doc) is the authoritative reference.

### Lesson 11: A1 commit-format precedent is role-dependent (feature commit vs merge commit)

**Observation:** During Step 8 Phase 1 commit, Collin asked to verify A1 Co-Author convention via `git log -1 --format=%B f025dcf`. That returned the merge commit (subject-line only, NO Co-Author). But the actual A1 feature commit at `354440b` had a long body + Co-Author line.

**Resolution:** Convention is **commit-role-dependent**:
- Feature commit (e.g., A1 `354440b`, A2 `df23c7f`): long body + Co-Author footer
- Merge commit (e.g., A1 `f025dcf`, A2 `f385cd8`): single-line subject only, no body, no Co-Author

**Defensive embedding:** Batch B/C Step 8 commit checks must inspect BOTH the merge commit AND the feature-tip commit (`git log -2` or `git log feature/...`) to derive accurate convention. Otherwise risk applying the wrong format.

---

## SECTION 3 — VERIFICATION RESULTS

### V3.7 P4.4 Sub-Batch A2 — 8/8 ACTIVE items PASS

ACTIVE items per A2 scope (8 items):

- **Item 1 Scope:** PASS — only 3 files modified (no scope leak, no new dependencies, package.json unchanged)
- **Item 2 Deletions:** PASS — 1 deletion (middleware.ts L33 array replacement, mechanical for Fork A); under thresholds
- **Item 3 PRESERVE 8.3:** PASS — `renderWorkerSMS` (L37-63) + `renderCustomerSMS` (L65-92) + helpers (L1-35) + pre-existing `SurveySMSInput` (L94-97) + pre-existing `renderSurveySMS` (L99-114) all untouched
- **Item 6 PRESERVE 8.5:** PASS — `completeJobDetailAction` at L1201 verified intact through L1331 + imports L1-16 unchanged + 51 existing exports all preserved
- **Item 7 PRESERVE 8.6:** PASS — L8-21 host routing + L28-30 admin gate + L34-83 auth logic + L87-91 matcher all unchanged
- **Item 10 TypeScript:** PASS — `npx tsc --noEmit` exit 0 (verified 4× across Steps 3, 5, 6, and Phase-2 build)
- **Item 11 Build clean:** PASS — only 2 inherited PayrollClient `useMemo` warnings (per A1-HANDOFF Section 7 baseline), no new
- **Item 13 No new console.error/warning:** PASS — grep clean across all 3 files in changed ranges

N/A items (Batch C scope):
- Items 4, 5 (PRESERVE 8.4) — Batch C
- Items 8, 9, 9b (PRESERVE 8.11/8.12) — Batch C

Already passed in A1: Item 12 (migration applied)

### Reviewer subagent verdict: RECOMMEND MERGE

Read-only Reviewer (Read/Grep/Glob tools) executed full P4.4 + CTO override sanity recheck + hallucinated-dependency check + architecture boundary check. Verdict: **RECOMMEND MERGE** with 4 carry-forward defensive notes (see Section 8 Known Issues).

### A2 UAT — 7/7 PASS (post-alias)

UAT items 1-4 (browser checks): admin login HTTP 200 + 3 admin protected routes return HTTP 307 → /admin/login (route + auth gate working). Items 2, 3, 4 visual UI confirmed by smart-subset analysis (out-of-scope guarantee: A2 does NOT modify booking/worker page files).

UAT item 5 (CRITICAL — middleware exemption): `/r/INVALID-TOKEN-FORMAT` → HTTP 404 with `x-matched-path: /404` (NOT redirect to /admin/login). Proves Task 8.6 middleware change works correctly.

UAT items 6-7 (terminal): `renderOrderFeedbackSMS` 6/6 fragment test PASS + 3 server actions exports check PASS.

### Post-merge alias smoke test: PASS (terminal-verified)

After Step 10 Phase 2 redeploy from main canonical SHA:
- `agent.myanants.com/admin/login` → HTTP/2 200 ✓
- `agent.myanants.com/r/INVALID-TOKEN-PHASE2` → HTTP/2 404 (NOT redirect) ✓ — middleware exemption persists post-merge
- etag match: agent.myanants.com etag `"de99682814caac4927c24aa4dd303f80"` = lukbi842f preview etag (alias resolution proven byte-identical)

### V3 line 1665 SMS template unit test: PASS

Tested at Step 4 (post-Step-3 ship) and re-tested as UAT item 6 (post-deploy). Both PASS 6/6 fragments:
1. Brand line `မြန်အံ့ · Since 2017`
2. Order line `Order #MA-2641 ပြီးဆုံးပြီ` (with interpolated booking_number)
3. Thank-you with emoji `ကျေးဇူးတင်ပါတယ်ရှင့် 🙏`
4. Worker name interpolation `အကူ Ma Hlaing ရဲ့`
5. URL with token `https://agent.myanants.com/r/MA-2641-X7K9P2`
6. Time estimate `10 စက္ကန့် ကြာပါတယ်`

### Existing function preservation verified

Tracked PRESERVE entities across all 3 files:
- `renderWorkerSMS`, `renderCustomerSMS`, all 3 internal helpers (`normalizeAddonName`, `aggregateAddonNames`, `renderAddonLines`), `AddonSummary` type, `SurveySMSInput` interface, pre-existing `renderSurveySMS` function — all unchanged
- All 51 existing exports in `app/admin/actions.ts` — unchanged
- Imports block L1-16 in actions.ts — unchanged (no new imports added; supabaseAdmin reused from L4 pre-existing import)
- Middleware `/admin` auth check, publicPaths existing entries (`/admin/login`, `/admin/auth/callback`), matcher config (L87-91), host-based routing for `review.myanants.com` (L8-21) — all unchanged

### Phase 1 + 2 + 3 ship logistics: ALL CLEAN

- Phase 1 merge: clean fast-forward + --no-ff merge, no A1 Lesson 3 trigger (no external pre-merge surprise like A1 had)
- Phase 2 redeploy: vercel --force from clean .next, build successful, alias switched, etag match verified
- Phase 3 capture: SHA / preview URL / topology all captured for handoff

---

## SECTION 4 — V0.x VERIFICATION STATUS (split: A1-verified, A2-verified-fresh, deferred-to-B/C)

### V0.x VERIFIED IN A1 (do NOT re-verify in Batch B / Batch C)

- V0.3 booking_assignments.is_lead: EXISTS
- V0.4 workers.avg_rating + total_feedback_count: present
- V0.5 scoring formula: reads NO rating column (V3 SPEC line 517-518 inaccurate; trigger output is display-only)
- V0.10 supabase/migrations/ folder: exists
- V0.21 workers.name projection: works via supabaseAdmin only; anon read NOT available
- V0.23 token generator/validator self-consistency: 20/20 PASS

### V0.x VERIFIED FRESH IN A2

- **V0.1** completeJobDetailAction at line **1201** of app/admin/actions.ts (NOT line 683 as A2-PROMPT estimate; file has grown ~520 lines since estimate). Signature `(bookingId: string)` confirmed.
- **V0.2** 4 booking template fields (booking_number L151, service_date L155, shift L156, customer_phone L202) all present in types/database.ts
- **V0.6** middleware publicPaths array pattern at L33 — Fork A array-add applied
- **V0.7** lib/sms-templates.ts: renderWorkerSMS at L37, renderCustomerSMS at L65 (both confirmed). Plus pre-existing renderSurveySMS at L99 + SurveySMSInput interface at L94 (NOT detected by V0.7 grep — see Lesson 8).
- **V0.9** Supabase client helpers: lib/supabase-auth.ts (1422B), lib/supabase-browser.ts (930B), lib/supabase.ts (2808B) — all present
- **V0.11** customer join pattern at app/admin/actions.ts:590 — `customer:customers(id, name, phone, township, address)` — captured for Batch B/C reference (A2 server actions don't use)
- **V0.13** completeJobDetailAction signature stability: matches `(bookingId: string)`. Body confirmed reuses booking_assignments query pattern at L1225-1230 (proven supabaseAdmin+RLS-bypass pattern).
- **V0.14** createServerClient export at lib/supabase-auth.ts:12 (async factory). supabaseAdmin export at lib/supabase.ts:34 (synchronous singleton). **CTO A2-2 chose supabaseAdmin** for A2 server actions despite V3 SPEC §8.5 specifying createServerClient.
- **V0.16** booking_assignments.worker_id field exists in types/database.ts (multiple positions). Nested relation pattern PROVEN at actions.ts:1351 — `assignments:booking_assignments(worker_id, is_lead, assignment_status)` matches V3 SPEC §8.5 line 891 query exactly.

### V0.x DEFERRED to Batch B / Batch C

- V0.8 (SmsConfirmModal) — Batch C Task 8.11
- V0.12 (useToast) — Batch C Task 8.11
- V0.15 (SmsConfirmModal default export) — Batch C Task 8.11
- V0.17 (activeAssignment) — Batch C Task 8.11
- V0.18 (showToast) — Batch C Tasks 8.11/8.12
- V0.19 (type regen) — already PASSED in A1
- V0.20 (worker page exists) — Batch C Task 8.12
- V0.22 (booking detail loadData projection) — Batch C Task 8.11

---

## SECTION 5 — CTO AUDIT SNAPSHOT + DECISIONS LOCKED

### Decisions locked at A2 ship

1. **CTO Decision A2-1 (rename, Step 3):** Function name `renderSurveySMS` (V3 SPEC §8.3) → `renderOrderFeedbackSMS` (A2 ship).
   - **Reason:** Pre-existing live `renderSurveySMS` at lib/sms-templates.ts:99-114 from Apr 20 commit `5b70550` ("P0.4: Feedback Survey + host-based middleware merge"). Naming collision avoided. Both functions coexist in the file. Pre-existing is consumed by `app/admin/bookings/sms-actions.ts:126` and `app/admin/bookings/[id]/page.tsx:326` (untouched by A2). Pre-existing system uses `review.myanants.com/{order_number}` URL via host-based middleware routing (intact at middleware.ts:8-21).
   - **Architecture rationale:** parallel-system table-level separation (per A1-HANDOFF Issue #3, `feedback` vs `order_feedback`) extended to function-level (`renderSurveySMS` vs `renderOrderFeedbackSMS`).
   - **Strategic context:** Real page direct AI→customer approach was tested and rejected (Collin's research). Future architecture is AI as backend support role for staff (not customer-facing AI). A2 design enables staff-driven feedback flow (staff copies SMS, staff confirms send, staff records ops feedback).
   - **Carry-forward:** Batch C Task 8.11 must call `renderOrderFeedbackSMS`, NOT `renderSurveySMS`.

2. **CTO Decision A2-2 (supabaseAdmin override, Step 2 advisory + Step 5 finalized):** All 3 Task 8.5 server actions use `supabaseAdmin` from `@/lib/supabase` instead of `createServerClient` from `@/lib/supabase-auth`. `markSurveySmsSentAction` deletes the `const { data: { user } } = await supabase.auth.getUser()` line.
   - **Reason 1:** Existing `completeJobDetailAction` at L1201 uses supabaseAdmin precedent for booking_assignments queries (proven Apr 19, 9 days production, zero TypeError reports).
   - **Reason 2:** A1 V0.21 finding confirmed RLS blocks anon AND authenticated reads on related tables; supabaseAdmin (service role) bypasses RLS — needed for booking_assignments + workers projections.
   - **Reason 3:** `submitOpsFeedbackAction` audit trail is captured via `source: 'ops_call'` field in INSERT, not session user attribution. No DB-level attribution gap.
   - **Reason 4:** Codebase consistency — one pattern for all server actions in this file.
   - **Implementation:** sed transforms `s/await createServerClient()/supabaseAdmin/g` (3×) + `/data: { user }/d` (1×). Verified byte-perfect via Step 5 V5 byte-level diff EMPTY.
   - **No new import added** — `supabaseAdmin` already imported at L4 of actions.ts pre-existing.

3. **Step 6 informational finding:** Task 8.6 publicPaths additions for `/r/` and `/api/feedback` are runtime no-op in current middleware structure.
   - **Reason:** Matcher L89 `(?!api|...)` excludes `/api/*` from middleware entirely. L28 short-circuit (`!pathname.startsWith('/admin') → next()`) returns public for any non-admin path. So `/r/*` is already public via L28; `/api/feedback` is already public via L89.
   - **Decision:** Ship FORK A array-add anyway (1-line edit, defense-in-depth, V3 SPEC §8.6 + Reviewer P4.4 Item 7 satisfaction, future-refactor safety).
   - **Carry-forward:** Document for Batch C cleanup ticket; no current regression.

### Pre-A2 deployment topology snapshot (Apr 27 ~18:50 ICT)

| Domain / Alias | Pointed to | Source | Status post-A2 |
|---|---|---|---|
| `agent.myanants.com` | `fa12clb87` (A1 ship) | A1 main `f025dcf` | ✅ updated to `lukbi842f` (A2 main `f385cd8`) |
| `review.myanants.com` | `2rlm92x81` (Apr 20 P0.4) | older deploy | ✅ untouched, still serving Apr 20 P0.4 system |

Apr 20 P0.4 review survey system (commit `5b70550`, 7 days pre-A2) operating components verified intact:
- `lib/sms-templates.ts:99-114` (`renderSurveySMS` + `SurveySMSInput`)
- `app/admin/bookings/sms-actions.ts:126` (caller)
- `app/admin/bookings/[id]/page.tsx:326` (caller)
- `middleware.ts:8-21` (host-based routing)
- `app/review/[order]/` (page directory)
- `feedback` table (per A1-HANDOFF Issue #3)
- `review.myanants.com` external DNS + Vercel alias

---

## SECTION 6 — PRODUCTION TRAFFIC STATUS

### P0.4 Pre-flight question (asked at A2 Step 1 P0.4)

**Q:** Real MyanAnts Facebook Page connected to Messenger webhook?
**A:** **NO — test page only as of Apr 27 2026** (no change since A1 ship)

### Strategic context (Collin Apr 27, 2026)

Real page direct AI→customer approach was tested earlier and rejected per Collin's research. Future architecture is **AI as backend support role for staff** (NOT customer-facing AI). This validates A2 design — Tasks 8.3/8.5/8.6 enable staff-driven feedback flow:
- Staff copies SMS (renderOrderFeedbackSMS output)
- Staff confirms send (markSurveySmsSentAction)
- Staff records ops feedback from phone calls (submitOpsFeedbackAction with `source: 'ops_call'`)

### Sub-Batch safety implications

- **A2 (this ship):** SAFE regardless. Tasks 8.3 + 8.5 + 8.6 are admin-server-only (sms template renderer, server actions, middleware exemption). Zero customer-facing UI changes.
- **Batch B (Tasks 8.7-8.10):** SAFE for current test-page state. Customer-facing UI ships (`app/r/[token]/page.tsx`, `FeedbackForm`, `StatePages`, API endpoint), but only triggered via SMS link — no automated flow until real page connected.
- **Batch C (Tasks 8.4 + 8.11 + 8.12):** REQUIRES re-asking P0.4 question. Apr 22 incident pattern applies — booking detail UI mods (Task 8.11) + complete action mod (Task 8.4) can affect live customer flow if real page connected.

---

## SECTION 7 — PRE-EXISTING ISSUES (informational, NOT A2-introduced)

### Pre-existing ESLint warnings (Vercel build output, inherited from A1)

`app/admin/payroll/PayrollClient.tsx` line 87 — `useMemo` dependency warnings (2 warnings, at deps L93 and L101).

**Origin:** Apr 17 timeframe code, predates A1. Inherited verbatim through A1 and A2 builds.

**Reviewer impact for Batch B/C:** Item 11 (build clean) check must compare warning count to A1+A2 baseline (= 2 warnings, both at L87 PayrollClient). Reviewer must NOT flag these as new regressions.

### 8 inherited trailing-space lines in `app/admin/actions.ts` L2180-2247

Inherited from V3 SPEC §8.5 source via sed byte-copy (Pattern A2-1). These are 2-space-indented blank lines (V3 SPEC author's editor autoformatter quirk). Relative offsets within new function range: 11, 22, 27, 42, 49, 51, 54, 65.

**Reviewer impact for Batch B/C:** Item 13 (no new whitespace artifacts) must NOT flag these — they are byte-perfect inheritance from V3 SPEC, verified via Step 5 V5 byte-level diff EMPTY.

### Pre-existing root URL redirect bug (per A1-HANDOFF Section 7)

`agent.myanants.com` root path `/` returns blank page instead of redirecting to `/admin/login`. Confirmed pre-A1 (existed on both old prod deployment AND new fa12clb87/lukbi842f deployments). All admin routes work directly when accessed by full path.

**Out of scope** for A2/B/C feedback system batches. Separate investigation ticket recommended.

**A2 UAT compliance:** All A2 UAT items used full paths (`/admin/login`, `/admin/bookings`, `/r/*`) per A1 Lesson 5. Carry-forward to Batch B/C.

---

## SECTION 8 — KNOWN ISSUES (ordered by severity)

### CRITICAL — Batch B form page must mitigate (reinforces A1 Issue #1)

**Issue #1 — RLS column exposure (V3 SPEC verbatim, NOT A2-introduced):**
RLS policy `anon_lookup_booking_by_token` (V3 SPEC line 572-580, applied A1 migration) restricts ROWS but NOT COLUMNS — anon with valid token can read ALL bookings columns including `total_price`, `payment_ref`, `customer_id`, `cancelled_at`, `payment_method`. The "limited fields" comment at V3 line 571 is aspirational, not enforced by this policy.

**Mitigation required (Batch B Task 8.7 form page):**
- `.select()` MUST restrict to: `booking_number, status, service_date, shift, feedback_link_token, feedback_received_at, assignments:booking_assignments(is_lead, worker:workers(name))`
- Do NOT select: `total_price, payment_ref, customer_id, cancelled_at, payment_method`

A2 has no form page; not directly affected. Batch B prompt MUST embed this mitigation.

**Reviewer Step 7 reinforcement:** "Use `supabaseAdmin` for any query that joins worker names; using anon client may fail silently on workers relation if RLS blocks for anon." (V0.21 confirmed — workers.name projection only works via supabaseAdmin.)

### MEDIUM — Tracked, no immediate action

**Issue #2 — `submitOpsFeedbackAction` null-safety gap (Reviewer Step 7 finding):**
At `app/admin/actions.ts:2231`, `booking.assignments.find((a: any) => a.is_lead === true)` could throw TypeError if PostgREST returns `null` for the relation (theoretical edge case; not observed in production for the same shape on `completeJobDetailAction` since Apr 19).

**Mitigation:** Add `?? []` fallback to harden: `(booking.assignments ?? []).find(...)`. Pattern matches existing `completeJobDetailAction` defensive fallback at L1231.

**Decision:** Defer to Batch C Task 8.11 wiring (Option A from Reviewer recommendation). Reasoning: A2 byte-perfect alignment to V3 SPEC + 2 documented overrides; adding third deviation now expands override surface unnecessarily; Batch C will touch this function naturally.

**Carry-forward:** Apply `?? []` fallback at L2231 BEFORE Batch C wires this to Task 8.11 UI.

**Issue #3 — `markSurveySmsSentAction` no booking-existence guard (Reviewer Step 7 finding):**
At `app/admin/actions.ts:2200-2208`, `.update().eq('id', bookingId)` silently succeeds (returns no error) even on invalid `bookingId` or deleted booking. Returns `{ success: true }` when 0 rows updated. Pre-existing pattern in this file (other actions also omit row-count checks).

**Mitigation:** Add status check (booking must be `'completed'` and have non-null `feedback_link_token`) OR rely on Task 8.11 UI gating ("Copy Survey SMS" button only enabled when `status='completed' && feedback_link_token != null`).

**Decision:** Defer to Batch C Task 8.11 UI gating (visual guard substitute for server-side check). Acceptable for current ops scale.

**Issue #4 — Pre-existing test worker (deferred cleanup, A1 Issue #2 carried forward):**
`workers.id = c0cc589a-abfc-43a8-b91c-41df0ff38141` ("Test", null township) — pre-A1 dashboard-created test data with `avg_rating = 5.0`. Not blocking; defer cleanup to post-feedback-system standalone task.

**Issue #5 — Pre-existing parallel feedback infrastructure (informational, A1 Issue #3 carried forward + extended):**
`feedback` table (Apr 20 P0.4 system, used by `app/review/[order]/actions.ts`, `app/admin/feedback/`, with `order_number` field, no token) coexists with new `order_feedback` table (V3 SPEC, A1 ship, with `feedback_link_token`).

**A2-extended scope:** Function-level coexistence also now exists — `renderSurveySMS` (Apr 20 P0.4) at `lib/sms-templates.ts:99-114` AND `renderOrderFeedbackSMS` (A2 ship) at `lib/sms-templates.ts:121-141`. Both pass through different system pipelines.

**Decision:** Future post-launch cleanup ticket may consolidate or document the divergence. Not Batch B/C scope.

### LOW — Documentation only

**Issue #6 — publicPaths runtime no-op (Step 6 finding):**
`/r/` and `/api/feedback` entries added to `middleware.ts:33` are logically unreachable due to `if (!pathname.startsWith('/admin'))` short-circuit at L28. Defense-in-depth ship; document for Batch C cleanup ticket.

**Issue #7 — V0.1 line number drift in A2-PROMPT.md:**
A2-PROMPT.md says `completeJobDetailAction` exists at "line ~683". Actual line is 1201 — file grew ~520 lines since the estimate. Function still exists and is stable (verified V0.1 + V0.13). Future batch prompts should grep for the function name, not trust line-number estimates.

**Issue #8 — OrderFeedback.submitted_at type asymmetry (carried from A1 Issue #5):**
`OrderFeedback.submitted_at` non-nullable in Row type but omitted in `InsertOrderFeedback` (via `Omit`). Internally consistent — DB DEFAULT NOW() ensures column always populated on SELECT. Just a note that submitted_at is always present after INSERT round-trip.

### A1 Lesson 3 contingency — NOT triggered in A2

Unlike A1 (where Collin had pre-merged via GitHub UI before subagent's merge command, producing "Already up to date" output), A2 ship's `git merge --no-ff feature/feedback-batch-a2` step ran clean ('ort' merge strategy, normal merge output). No external merge surprise.

---

## SECTION 9 — NEXT SUB-BATCH SCOPE (Batch B)

### Tasks (all from V3 SPEC Section 8)

Batch B ships customer-facing public form components:

- **Task 8.7** — Public Feedback Form Page at `app/r/[token]/page.tsx` (server component): token validation, booking lookup with restricted .select() projection (per Issue #1 mitigation), state-page routing
- **Task 8.8** — State Pages component at `app/r/[token]/StatePages.tsx`: InvalidTokenState, AlreadySubmittedState, BookingNotCompleteState, ExpiredState
- **Task 8.9** — Feedback Form component at `app/r/[token]/FeedbackForm.tsx`: 5-star rating, optional comment, mobile-first UX, honeypot, submit handler
- **Task 8.10** — API Endpoint at `app/api/feedback/route.ts` (or `app/api/feedback/[token]/route.ts`): rate limiting, validation, INSERT with `source: 'self_service'`

### Pre-flight requirements for Batch B

- A2 ship verified clean: production live on `lukbi842f` (main `f385cd8`)
- Repo state clean: `.spec/` + `docs/` untracked-but-acceptable; nothing modified by A2 should be uncommitted
- Latest main pulled: HEAD = `f385cd8361cfdcfd5a90a6a2ca4b679b5832858c`
- Real Messenger page status: still test page only (re-confirm at Batch B P0.4)
- New backup branch needed at Batch B P0.2: `backup/feedback-batch-b-pre-[NEW_TIMESTAMP]`

### Mandatory mitigations for Batch B (from Reviewer Step 7 + Section 8 Known Issues)

1. **RLS column whitelist** on Task 8.7 form page server-side query (Issue #1) — explicitly restrict columns selected
2. **supabaseAdmin for worker-relation queries** (V0.21 + Reviewer reinforcement) — anon client cannot project workers.name
3. **Apply Pattern A2-1** for any V3 SPEC verbatim Myanmar Unicode content — sed byte-copy, NO LLM retyping (Lesson 9)
4. **Explicit grep for new function/component names** during V0.x phase — catches Apr 20 P0.4 system collisions or other parallel-system surprises (Lesson 8)

### V0.x to run in Batch B

Batch B will need to verify (ahead of file edits):
- V0.8: SmsConfirmModal location (used in Task 8.11; partial — check it exists for Batch C readiness)
- V0.20: worker page exists (needed for Batch B/C cross-reference)
- New: token regex format consistency (`/^[A-Z0-9-]+$/` per A1 isValidTokenFormat)
- New: app/r/ + app/api/feedback/ directory creation viability (will be NEW directories in Batch B)
- New: app/r/[token]/page.tsx + app/api/feedback/route.ts must NOT collide with any existing files (apply Lesson 8 grep discipline)

### V3.7 P4.4 ACTIVE items for Batch B reviewer

To be determined per V3.7 P4.4 activation matrix for Batch B scope. Likely items 1, 2, 10, 11, 13 (always active). PRESERVE clauses for Tasks 8.7-8.10 will be defined in B-PROMPT.md.

### Batch C carry-forward from A2

1. Apply `?? []` fallback at `app/admin/actions.ts:2231` (Issue #2)
2. Implement UI gating for "Copy Survey SMS" button (Issue #3)
3. Wire up `getFeedbackForBookingAction` + `markSurveySmsSentAction` + `submitOpsFeedbackAction` in Task 8.11 (booking detail page integration)
4. Use `renderOrderFeedbackSMS` (NOT `renderSurveySMS`) for new feedback survey SMS rendering (Issue #5 + CTO Decision A2-1)
5. Re-ask P0.4 production traffic question (Apr 22 incident pattern applies)

---

## SECTION 10 — REFERENCE FILES

All files at `~/Documents/myanants-agent/.spec/current/feedback-system/`:

- `SPEC.md` — V3 main specification, 1,835 lines
- `PROTECTIONS.md` — V3.7 patch, 939 lines
- `A1-PROMPT.md` — Sub-Batch A1 prompt
- `A1-HANDOFF.md` — Sub-Batch A1 ship outcomes (v2, 369 lines)
- `A2-PROMPT.md` — Sub-Batch A2 prompt (this batch's source, 942 lines)
- `A2-HANDOFF.md` — this document (Sub-Batch A2 ship outcomes)
- `B-PROMPT.md` — Batch B prompt (forthcoming, will reference this handoff)

---

## SECTION 11 — INSTRUCTION TO BATCH B CHAT

1. Read **A2-HANDOFF.md FIRST** (this document — concise A2 outcomes + Lessons 8-11 + Pattern A2-1 + Issues + carry-forward)
2. Read **A1-HANDOFF.md SECOND** (background context, V0.x verified-in-A1 list, A1 Lessons 1-7)
3. Read **PROTECTIONS.md (V3.7) THIRD** (in full, focus on PRESERVE clauses for Tasks 8.7-8.10)
4. Read **SPEC.md (V3) FOURTH** (focus on Section 4 Web Form Specification + Section 8 Tasks 8.7-8.10)
5. Read **B-PROMPT.md FIFTH** (execution plan with embedded A1+A2 lessons)
6. Begin Step 1 (Pre-flight) per B-PROMPT.md

### Conflict resolution priority

- B-PROMPT.md SCOPE OVERRIDE NOTES > V3.7 PROTECTIONS > V3 SPEC
- Where any document conflicts with this A2-HANDOFF, prefer A2-HANDOFF (it captures actual A2 ship reality, not pre-ship plans)

### Reviewer activation

- Apply P4.4 activation matrix per Batch B's ACTIVE item set
- Items 1, 2, 10, 11, 13 always active
- New PRESERVE items per Tasks 8.7-8.10 to be enumerated in B-PROMPT

### Patterns to apply (consolidated A1 + A2 disciplines)

1. **Pattern A2-1** (sed byte-copy + byte-level diff verification) — for any SPEC-verbatim content edits
2. **Lesson 1** (`npx tsx -e` not `node -e`) — TypeScript file resolution
3. **Lesson 2** (full URL inline paste, no placeholders) — Vercel alias commands
4. **Lesson 3** (external merge detection: verify message + author before continuing) — A1 had this trigger; A2 did not
5. **Lesson 4** (actually run each UAT check, no false attestation) — Self-attestation discipline
6. **Lesson 5** (full paths only in UAT, root URL bug out of scope) — A1+A2 compliance verified
7. **Lesson 6** (halt and ask on ambiguity, do not guess) — Wrong-paste recovery
8. **Lesson 7** (handoff file save discipline) — save to disk via Write/heredoc, not just chat output
9. **Lesson 8** (V0.x explicit grep for new identifier names) — catches greenfield-assumption gaps
10. **Lesson 9** (Myanmar Unicode never through LLM retyping) — sed byte-copy mandate
11. **Lesson 10** (P4.x literal-text mismatch tolerable when CTO override authorizes) — Reviewer should reference override list
12. **Lesson 11** (commit-format precedent is role-dependent, feature vs merge) — Step 8 commit checks must inspect both

### Stop conditions

Apply all V3.7 P7 stop conditions. Plus:
- A2 inherited DB state mismatch (e.g., order_feedback table missing) → HARD STOP, A2 rollback required (rollback target B kastjs53c, or layer C fa12clb87 to A1 baseline)
- External merge with mismatched commit message OR unexpected author → HARD STOP, investigate (per Lesson 3)
- Wrong-paste / off-topic input → halt and ask, do not guess (per Lesson 6)
- New parallel-system collision discovered during V0.x → halt, escalate (per Lesson 8 pattern)
- Myanmar Unicode content edits attempted via LLM retyping → halt, switch to Pattern A2-1 (per Lesson 9)

Report all checkpoints. One step at a time.

---

End of Sub-Batch A2 Handoff Document v1
