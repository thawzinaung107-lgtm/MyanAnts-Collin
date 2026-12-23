# Sub-Batch C Ship HANDOFF (Apr 28 2026)

## Overview

Sub-Batch C completed Apr 28 today: 3 sub-ships (C1 + C2 + C3) + null-guard fix shipped end-to-end via Topology Z parallel pattern (2nd empirical application after Sub-Batch B Apr 28 morning).

## Ship Summary

### C1 — Token Generation in completeJobDetailAction

- **Commit:** `c415b18` → null-guard `ed1fe41`
- **Task:** Sub-Batch C / Task 8.4
- **File:** `app/admin/actions.ts` L1339-1366 (post-merge)
- **Decision PL-1 Option B:** caller return shape preserved (void return; token assignment is internal-only side effect)
- **Decision PL-2:** A1 utility `lib/feedback-token` imported and consumed (no inline duplication)
- **Pattern A2-1 transforms:** `booking` → `completedBooking` (TS2451 shadowing avoidance), `error` → `tokenErr` (catch scope hygiene)
- **Phase 12.6 HIGH advisory:** null-guard for `booking_number` addressed via Phase 20 (commit `ed1fe41`) — mirrors existing no-lead-worker null-guard pattern in same function
- **Contract G token format compliance:** 20/20 empirical (token format matches spec)
- **Contract F provided:** `bookings.feedback_link_token` write path live for downstream consumers (C2 + B-ship `/r/[token]`)

### C2 — Booking Detail Survey SMS + Apr 20 P0.4 Client-Side Supersession

- **Commit:** `6b33fc0`
- **Task:** Sub-Batch C / Task 8.11 + Issue #2/#3/#4/#5 absorption (A2-HANDOFF Section 9 carry-forward)
- **Files:** `app/admin/actions.ts` (BookingDetailRow type extension at L540-542 + Issue #2 `?? []` fix at L2234) + `app/admin/bookings/[id]/page.tsx` (Apr 20 P0.4 client-side display superseded + V3 Survey SMS section + V3 Customer Feedback section)
- **2 strategic halts authorized mid-ship:**
  - **PL-2-7 ad-hoc:** BookingDetailRow type extended with 3 A1-shipped nullable fields (`feedback_link_token`, `feedback_received_at`, `feedback_link_sent_at`) — codified in V3.10 P11.12
  - **PL-2-8 ad-hoc:** Apr 20 P0.4 client-side feedback display (page.tsx L51 import + L169-174 state + L184-190 fetch + L592-636 JSX) superseded by V3 SPEC verbatim — codified in V3.10 P11.10
- **Apr 20 P0.4 SMS template L324 UNTOUCHED** (sub-SPEC PRESERVE-listed)
- **Apr 20 P0.4 actions.ts file UNTOUCHED** (`getFeedbackByOrderNumber` preserved for any other callers)
- **Issue #5 OVERRIDE:** `renderOrderFeedbackSMS` for V3 section only (CTO Decision A2-1 ratification)
- **Issue #3 UI gating:** `status='completed' && feedback_link_token != null && !feedback_received_at`

### C3 — Worker Page Rating Display + V3 Customer Feedback Section

- **Commit:** `bfce7fb`
- **Task:** Sub-Batch C / Task 8.12
- **Files:** `app/admin/actions.ts` (append `getRecentFeedbackByWorkerAction` at end) + `app/admin/workers/[id]/page.tsx` + `app/admin/workers/[id]/WorkerDetailClient.tsx`
- **1 strategic halt authorized mid-ship:** Path A (V3 BEFORE Apr 20 P0.4 placement, sub-SPEC Section 5.4 verbatim)
- **Apr 20 P0.4 worker_feedback section UNTOUCHED** (content-anchored md5 `0b93d81e0a13cd55c7e5f355b256fd71` verified post-shift L298 → L329) — codified in V3.10 P11.11
- **Avg Rating StatCard sub-text replacement** per sub-SPEC Section 5.4 Item 2 (1 deletion, only authorized mutation)
- **Contract J RLS-aware projection:** whitelist `(id, booking_id, rating, comment, source, submitted_at, booking:bookings(booking_number))` — sensitive fields (`customer_phone`, `ip_address`, `user_agent`) explicitly excluded
- **A1 trigger §5.1.4 read-only consume:** `workers.avg_rating` + `workers.total_feedback_count` display only, no write path
- **Edit tool trailing-whitespace incident:** detected post-edit via git diff (V3.9 P1.7 mandate functioned as designed) + rolled back via Python byte-write — codified in V3.10 P11.13

## Phase 17 Sequential Merge

- **Order:** C1 → C2 → C3 (3 disjoint actions.ts regions verified pre-merge)
- **C1 merge SHA:** `0f7a6c3`
- **C2 merge SHA:** `6394208` (auto-merge clean — actions.ts disjoint regions confirmed)
- **C3 merge SHA:** `5013f79` (auto-merge clean — append-only at end of actions.ts)
- **Null-guard merge SHA:** `ed1fe41` (Phase 20)

## Phase 18 + Phase 20 Production Deploy

- **Phase 18 deployment:** `dpl_51qP4ifAW8bc2ezmYvVaeYE1KwMX` (Sub-Batch C live)
- **Phase 20 deployment:** `dpl_53imrG9zPp5uXCWEtQePTr3smgNw` (post-null-guard, current production)
- **agent.myanants.com:** `myanants-agent-60sks4gi8-...` (Phase 20 final)
- **review.myanants.com PRESERVE intact:** `myanants-agent-2rlm92x81-...` (Apr 20 P0.4 untouched across both deploys)

## Phase 19 UAT Verification

- **Result:** ALL PASS 9/9 — production end-to-end verified
- **Bonus findings:**
  - Codex auto-marked Customer SMS + Worker SMS sent flags (production gating logic correctly applied)
  - UI copy "Send Survey SMS" (V3 SPEC ideal) vs "Copy Survey SMS" (production semi-automated workflow reality) — codified in V3.10 P11.15

## V3.10 Critical Lessons Codified

6 new entries added to PROTECTIONS.md:

- **P11.10:** Sub-SPEC drafting full file scan + dual-surface inventory mandate (proven by C2 PL-2-8 mid-ship halt)
- **P11.11:** Content-anchored PRESERVE verify > line-anchored (proven by C3 V3 BEFORE shift)
- **P11.12:** Type-extension authorization for upstream-shipped schema fields (proven by C2 PL-2-7 mid-ship halt)
- **P11.13:** Edit tool trailing-whitespace silent normalization caveat (proven by C3 Edit tool incident)
- **P11.14:** Smoke test instruction precision (proven by Phase 18 review.myanants.com root 404 over-specification)
- **P11.15:** Production UI copy empirical capture during sub-SPEC drafting (proven by UAT Step 4 copy divergence)

## Pre-Existing Production Bugs Documented (Future Ship)

NOT caused by Apr 28 today work; discovered during UAT (Phase 19); deferred to future ship cycle. Codified in PROTECTIONS.md Section P12.

- **P12.1:** `/api/admin/price-preview` 400 (booking creation blocker — HIGH priority)
- **P12.2:** Booking discard server action loop (booking cancellation blocker — HIGH priority)

## Topology Z Parallel Pattern — 2nd Empirical Application

- **1st application:** Sub-Batch B Apr 28 morning (3 parallel ships — API + UI-FORM + UI-STATES)
- **2nd application:** Sub-Batch C Apr 28 afternoon (3 parallel ships — C1 + C2 + C3) — THIS HANDOFF

Pattern proven robust under stress: 4 strategic halts (PL-2-7 + PL-2-8 + Path A + null-guard) all caught + resolved without scope drift or regression.

## Backup Branch

- **`backup/pre-c1-ship-20260428-113850`** retained until May 5 2026 (rollback path available)

## Production Live State (Apr 28 close)

- **agent.myanants.com:** V3 + B ship + Sub-Batch C + null-guard live
- **review.myanants.com:** Apr 20 P0.4 dual-system coexisting (untouched)
- **End-to-end customer feedback flow:** OPERATIONAL
