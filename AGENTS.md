# AGENTS.md — MyanAnts Agent Rules

> Single source of truth for any AI agent working on this codebase.
> Read this ENTIRELY before starting any task.
> Pairs with `CLAUDE.md` (project instructions, identical authority).

## Project Context

- **App**: MyanAnts Booking Agent (`agent.myanants.com`) — Facebook Messenger AI booking bot for Myanmar home-service customers (cleaning, deep clean, renovation, repair)
- **Stack**: Next.js 14 (App Router) + TypeScript + Tailwind CSS + Supabase + Vercel + Anthropic Claude API
- **Architecture**: AI-intent-driven (NOT state machine). Webhook → intent extraction → field collection → confirm → booking
- **Owner**: Collin (Aung Paing) — reviews and merges all PRs manually. Only Collin deploys.
- **Working dir**: `~/Documents/myanants-agent`
- **Facebook App**: MyanAnts Booking (ID 2160271798100274), Development mode

## Build & Test Commands

```bash
export PATH="/opt/homebrew/opt/node@25/bin:$PATH"   # required for node 25
npm ci                  # install (use ci, not install)
npx tsc --noEmit        # type check — MUST pass before PR
npm run lint            # eslint — MUST pass before PR
npm run build           # next build — MUST pass before PR
npm run dev             # local dev (port 3000)
```

## Deploy SOP

**Agents NEVER deploy. Only Collin deploys.** If asked, refuse and flag.

```bash
export PATH="/opt/homebrew/opt/node@25/bin:$PATH"
npx vercel --force                              # preview only — NEVER --prod
# test the preview URL end-to-end (webhook + UI)
npx vercel alias [preview-url] agent.myanants.com
```

- **NEVER** run `npx vercel --prod` (skips alias gate)
- Deployment Protection MUST stay OFF (webhook fails otherwise)
- Preview env vars MUST be set separately from Production (no inheritance): `MESSENGER_VERIFY_TOKEN`, `MESSENGER_PAGE_ACCESS_TOKEN`, `ANTHROPIC_API_KEY`
- Run webhook test payload after every deploy
- File-hash verify post-deploy (compare local vs deployed bundle if regression suspected)

## Safety Zones

### RED — NEVER TOUCH (human-only, agent autonomous = forbidden)

These files require manual human review every time. Agents draft and stop:

- **Webhook handler**: `app/api/messenger/webhook/route.ts`, `app/api/viber/webhook/route.ts`, any messenger send/receive guard
- **Pricing calc**: `lib/booking-engine.ts` (`calculatePrice`, `effectiveServicePrice`, `SHIFT_TIMES`), `/admin/pricing` mutation paths
- **Authentication / session / middleware**: `middleware.ts`, `lib/supabase.ts` admin client, any auth helper
- **Supabase RLS** + database migrations: `supabase/migrations/**` (NEVER retroactively edit applied migrations)
- **Admin gates**: access-control columns, admin bypass checks, audit log writers
- **Env files**: `.env`, `.env.local`, `.env.production`
- **Deploy config**: `vercel.json`
- **Agent config**: `AGENTS.md`, `CLAUDE.md`, `.claude/` directory files (rules, agents, settings)

### YELLOW — Draft Only (AI writes, human reviews carefully)

- SMS templates + send paths (`lib/sms.ts`, copy-ready manual-send templates)
- Booking flow logic (`handleBookingIntent`, `handleRebookIntent`, `handleShiftSelection`, field-collection sequencing)
- Worker auto-assignment engine (Stage 1/2/3 info-gating)
- Claude prompt changes (`lib/claude.ts` system prompts, `extractBookingIntentFromHistory`)
- Any NEW API route under `app/api/`
- Database schema changes (even non-RLS)
- Edge Functions / cron jobs (Stage 3 5:30 PM scheduler, expire-trials)

PR title MUST include `YELLOW ZONE` if any YELLOW file is touched.

### GREEN — Agent Safe (can complete overnight)

- UI components and pages (React/JSX) outside auth/payment paths
- Tailwind styling
- TypeScript refactoring (type improvements, interface extraction)
- Test generation (unit, integration, Playwright)
- Documentation, README, spec drafting
- Admin CRUD display pages (read-only views)
- Code cleanup (dead code removal — within deletion thresholds, see below)
- Analytics UI (dashboard, charts, display only)

## Subagent Invocation

- **`@implementor`** (`.claude/agents/implementor.md`) — builds features end-to-end from `SPEC.md`. Worktree-isolated. Reads spec → task breakdown → typecheck → commit. Never touches RED zone files.
- **`@reviewer`** (`.claude/agents/reviewer.md`) — read-only deep code reviewer. Tools: Read/Grep/Glob/Bash only. Flags safety-zone violations, logic errors, scope drift, hallucinated dependencies, deletion threshold breaches.

NEVER combine implement + review in the same agent invocation.

## SPEC Entry Pattern

Specs live at `.spec/current/[feature-slug]/`:

```
.spec/current/[feature]/
  SPEC.md           # full feature spec (PRESERVE section mandatory)
  PROTECTIONS.md    # zone map for this feature
  [N]-PROMPT.md     # batch-scoped agent entry point
  [N]-HANDOFF.md    # post-batch handoff doc
```

### Current active SPEC

- **Feature**: feedback-system
- **Active prompt**: `.spec/current/feedback-system/B-PROMPT.md` (Sub-Batch B — Tasks 8.7+)
- **PROTECTIONS**: `.spec/current/feedback-system/PROTECTIONS.md` (V3.8 — P11 workflow doctrine inherited)
- **Completed batches**: A1 (Apr 27), A2 (Apr 27)

Every SPEC.md MUST include a `PRESERVE` section listing routes/UI/DB schema that MUST NOT change. If a PRESERVE item must change, split into a separate spec — never mutate inline.

## Coding Rules

1. **Optional chaining `?.` on ALL Supabase field access** — null returns crash without it
2. **Female bot voice ONLY** in Messenger replies: ကျွန်မ / ရှင် / နော် / ပါ. **NEVER** ကျွန်တော် / ခင်ဗျ / ခင်ဗျာ
3. **UI 2nd-person** (admin pages, dashboards, forms): gender-neutral သင်/သင့် — bot female-voice rule applies to chat replies only
4. **Myanmar Unicode primary** for all user-facing text. English for technical terms only. NEVER Zawgyi. Normal numerals only (no subscript unicode `₁₂₃`)
5. **No nuclear git**: never force-push, never rebase main, never `reset --hard` main, never delete branches without asking
6. **Imports**: `@/` path alias only. No relative imports deeper than `../`
7. **Supabase error check**: every call must check `error` before using `data`
8. **No new dependencies** without explicit approval. Flag in PR and STOP if a task seems to need one
9. **No hallucinated files** — only import from files that exist. Verify before writing
10. **App Router only** (`app/`). No `pages/` directory
11. **Dates**: native `Date` or `Intl.DateTimeFormat`. `date-fns` and `moment` NOT installed
12. **No deploy commands** from agents — never run `vercel`, `npx vercel`, or any deploy-related command

## Webhook Bug Prevention (production-incident-derived)

These rules exist because they have failed in production. Do not relax:

- **Vercel serverless = AWAIT before response** — NEVER void / fire-and-forget; Vercel kills detached tasks
- **Supabase duplicate check = SELECT-first-then-INSERT** — NEVER `.insert().select().maybeSingle()` with `ON CONFLICT`
- **Supabase `.not().in()` syntax**: NO quotes inside parens. Wrong: `'("completed","cancelled")'`. Correct: `'(completed,cancelled)'`
- **Response < 2 seconds** — Facebook timeout
- **Intent `'other'` fallback** → AI `chat()` response, NEVER complaint/handoff handler
- **Echo filter** (`sender_psid === page_id`), **dedup** (`external_message_id UNIQUE`), **media bypass**, **max-turns auto-handoff (≥6)**, **hard-mute (`is_bot_paused`)**, **30-min timeout reset** — DO NOT modify guard layer
- **Primary debug source** = Supabase `webhook_error_log` table. Vercel Hobby logs unreliable

## CC One Safety Rules (carried over)

- **Localhost test before deploy** — webhook smoke + UI golden path
- **No nuclear git** (see Coding Rules #5)
- **Optional chaining** (see Coding Rules #1)
- **File-hash verify post-deploy** — if regression suspected, diff local vs deployed bundle

## Deletion Thresholds (reviewer enforces)

- Single-file deletion **>100 lines** → mandatory human review flag
- Total PR deletion **>300 lines** → STOP, escalate to architect
- Apr 13 2026 incident reference: CLAUDE.md was overwritten 668→112 lines pre-git-init (no rollback)

## Self-Reflection Rule (locked Apr 24 2026)

Every bug or finding requires three questions BEFORE fix-forward:

1. Tactical bug or systemic pattern? If systemic → revise upstream commits
2. Alternative faster/better approach? (parallel ship, shared extract, scope re-order)
3. Does the SPEC/plan need weakness pre-correction in pending items?

## V3.8 PROTECTIONS Reference

The active feedback-system spec inherits **V3.8 P11 workflow doctrine**:

- Mega-chunk default (3–5 sections per agent prompt)
- Pre-authorized adjustments inline (line numbers, typos, format) — no halt
- Halt only at strategic boundaries (RED zone scope ambiguity, breaking-change risk, missing source content)
- Atomic Write (NOT heredoc) for spec files — A1 Lesson 7 + V3.8 P11.6

Full zone map and batch-scoped protections: `.spec/current/feedback-system/PROTECTIONS.md`

## Branch Naming

```
feature/[short-description]    # new features
fix/[short-description]        # bug fixes
refactor/[short-description]   # code cleanup
docs/[short-description]       # documentation
backup/pre-[event]-[YYYYMMDD-HHMMSS]   # auto-created by SessionStart hook
```

## PR Requirements

- Title: clear one-line summary, prefix `YELLOW ZONE` if applicable
- Description: what changed and why
- Must pass: `npm run build` + `npx tsc --noEmit` + `npm run lint`
- One logical change per PR — no bundling unrelated changes
- Verification Shield checklist completed (typecheck pass, build pass, reviewer flags 0, deletion within thresholds, PRESERVE items verified, localhost webhook test green)

## Common Gotchas

- `next/image`: always set `width`/`height` or `fill`
- Supabase `createClient` differs across server / client / middleware — match existing patterns
- Vercel build output < 50 MB
- `public/` static assets — do not delete or reorganize without approval
- Quick Reply title max **20 chars** (longer = silently dropped by Facebook)
- Quick Reply max **13 buttons** per message (more = all dropped)
- Buttons required → `sendTextWithQuickReplies()`, NEVER `sendText()`
- `messaging_type: 'RESPONSE'` required in all send payloads
- 8hr service shift = `'full_day'` (9AM–5PM), NOT `'morning'`
- Team pricing = headcount × full price (the old 20% discount is REMOVED)
- `conversation_state = 'closed'` is terminal — always create new `service_request`, never reuse

## Pricing (May 2026 active — applied Apr 20 2026 production DB)

| Service | Price (MMK) |
|---|---|
| 3hr Standard | 50,000 |
| 3hr VIP | 75,000 |
| 8hr Standard weekday | 110,000 |
| 8hr Standard weekend | 135,000 |
| 8hr VIP | 160,000 |
| Tools add-on | 15,000 |
| Chemicals add-on | 25,000 |
| Full Pro-Kit | 35,000 |
| Survey fee (deep clean / renovation / repair) | 35,000 |
| Urgent fee (same-day) | 15,000 |
| Public holiday fee | 15,000 |

Old prices (45,000 / 65,000 / 100,000 / 140,000) are fully retired — NEVER reactivate.

## DO NOT

- Modify guard-layer logic without explicit approval
- Run `npx vercel --prod`
- Install new npm packages without approval
- Create new files unless necessary — edit existing
- Use nuclear git commands (`checkout --`, `reset --hard`, force push to main)
- Touch RED zone files autonomously
- Bundle unrelated changes in one PR
- "Cleanup while I'm here" additions outside spec In-Scope
