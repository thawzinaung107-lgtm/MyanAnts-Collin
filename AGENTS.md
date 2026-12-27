# AGENTS.md — MyanAnts Agent Rules

> Single source of truth for any AI agent working on this codebase.
> Read this entirely before starting. `CLAUDE.md` points here; if they
> ever conflict, this file wins.
>
> Guiding idea: **move fast inside GREEN, draft carefully in YELLOW,
> stop and ask at RED.** Do not ask permission for GREEN work — do it,
> verify it, commit it, report it.

## Project

- **App**: MyanAnts Booking Agent (`agent.myanants.com`) — Facebook
  Messenger AI booking bot for Myanmar home-service customers
  (cleaning, deep clean, renovation, repair)
- **Stack**: Next.js 14 (App Router) + TypeScript + Tailwind CSS +
  Supabase + Vercel + Anthropic Claude API
- **Architecture**: AI-intent-driven (NOT a state machine).
  Webhook → intent extraction → field collection → confirm → booking
- **Owner**: Collin (Aung Paing). Only Collin merges to `main` and
  deploys. Agents never deploy.
- **Facebook App**: MyanAnts Booking (ID 2160271798100274),
  Development mode
- **Business spec**: `CLAUDE_BUSINESS_SPEC.md` — read it before
  changing business logic, pricing, or worker flow.

## Environment

- Canonical dev copy on the VPS: `~/workspace/myanants-agent`
  (agent user). Older copies elsewhere are backups — do not work in
  them.
- Node 22 on the VPS (`node --version`). The old Mac path
  `/opt/homebrew/opt/node@25/bin` does not exist here — ignore it.
- Dev server: `npm run dev -- -H 127.0.0.1 -p 3000`
  (tmux session `myanants-dev`). Owner previews via SSH port forward.
- Supabase CLI is installed (`supabase --version`) and logged in.
  The linked cloud project is the **dev** project. Treat anything
  beyond it (production data, production project) as RED.

## Commands

```bash
npm ci                  # install (ci, not install)
npm run dev -- -H 127.0.0.1 -p 3000
npx tsc --noEmit        # typecheck — must pass before commit
npm run lint            # must pass before commit
npm run build           # must pass before PR / handoff
```

## How to work (the fast path)

1. **Start**: `git status`, read the task, check which zone the files
   you will touch belong to.
2. **GREEN**: just do it. No permission-asking, no plan-approval
   round trips. Small, focused commits on a feature branch
   (`feature/…`, `fix/…`, `refactor/…`, `docs/…`).
3. **Verify before you claim done**: typecheck + lint for code
   changes; build for anything structural; click through the dev
   server for UI changes; write/run a test when logic changes.
4. **Commit early and often** with clear messages. Never force-push,
   never rebase `main`, never `reset --hard` on `main`, never delete
   branches without asking.
5. **Report**: what changed, which files, how you verified, what is
   left. If you touched YELLOW, say so in the first line. If you hit
   RED, stop and hand over a draft + the exact question.
6. **Bug fixes**: investigate first (read related files, find root
   cause), then fix, then verify. Never skip the investigation, but
   do not wait for approval on a GREEN fix.

## Zones

### GREEN — work freely, no approval needed

- UI components and pages outside auth/payment paths
- Tailwind styling, layout, copy edits in admin UI
- TypeScript refactoring (types, interfaces, extraction)
- Tests: unit, integration, Playwright
- Documentation, README, spec drafting
- Admin CRUD **display** pages (read-only views), analytics UI
- Code cleanup / dead-code removal within deletion thresholds
- Dev tooling that does not change production behaviour
  (scripts, local seed data for the dev project, fixtures)
- New **draft** migration files for the dev Supabase project,
  tested locally / in-memory first (applying them is YELLOW, below)

### YELLOW — draft it, flag it, owner reviews before it lands

Write the code, commit it on a branch, and clearly flag it. Do not
merge, apply, or send until the owner reviews:

- Booking flow logic (`handleBookingIntent`, `handleRebookIntent`,
  field-collection sequencing)
- Worker auto-assignment engine (Stage 1/2/3 info-gating)
- Claude prompt changes (`lib/claude.ts` prompts,
  `extractBookingIntentFromHistory`)
- SMS templates and send paths (`lib/sms.ts`)
- Any NEW API route under `app/api/`
- Database schema changes and **applying** migrations
  (`supabase db push`) — even to the dev project, show the migration
  and a dry-run/preview first, then wait for the owner's go-ahead
- Edge Functions / cron jobs
- New npm dependencies (flag + stop; owner approves the package)

PR / handoff title must include `YELLOW ZONE` if any YELLOW file is
touched.

### RED — stop, draft only, owner decides

Never change these autonomously. Prepare a draft + explanation and
hand over:

- Webhook handlers and guard layer:
  `app/api/messenger/webhook/route.ts`,
  `app/api/viber/webhook/route.ts`, echo/dedup/media-bypass/
  max-turns/hard-mute guards
- Pricing calculation: `lib/booking-engine.ts` (`calculatePrice`,
  `effectiveServicePrice`, `SHIFT_TIMES`), `/admin/pricing`
  mutations, the price table itself
- Auth / session / middleware: `middleware.ts`, `lib/supabase.ts`
  admin client, auth helpers, admin gates, audit-log writers
- Supabase RLS policies; editing an already-applied migration
- Anything touching production: production Supabase project/data,
  production env vars, live Messenger/Viber tokens
- Env files (`.env*`) — never read values into chat, never commit
- Deploy config (`vercel.json`) and **all deploy commands**
- These rule files (`AGENTS.md`, `CLAUDE.md`, `.claude/`)

## Deploy (owner only)

Agents NEVER deploy. If asked, refuse and flag.

Owner's SOP: `npx vercel --force` (preview) → test preview
end-to-end → `npx vercel alias [preview-url] agent.myanants.com`.
Never `npx vercel --prod`. Deployment Protection stays OFF (webhook
needs it). Preview env vars are set separately from Production.

## Coding rules

1. Optional chaining `?.` on ALL Supabase field access.
2. Every Supabase call checks `error` before using `data`.
3. Bot voice in Messenger replies: **female only** —
   ကျွန်မ / ရှင် / နော် / ပါ. Never ကျွန်တော် / ခင်ဗျ / ခင်ဗျာ.
   Admin UI text: gender-neutral သင်/သင့်.
4. Myanmar Unicode primary for user-facing text; English for
   technical terms. Never Zawgyi. Normal numerals only.
5. Imports: `@/` alias only; no relative imports deeper than `../`.
6. No hallucinated files — verify a file exists before importing it.
7. App Router only (`app/`), no `pages/`.
8. Dates: native `Date` / `Intl.DateTimeFormat`. No date-fns/moment.
9. Edit existing files; create new files only when necessary.
10. No "cleanup while I'm here" outside the task scope.

## Webhook rules (production-incident-derived — do not relax)

- Vercel serverless: **await everything** before responding; never
  fire-and-forget.
- Duplicate check: SELECT-first-then-INSERT; never
  `.insert().select().maybeSingle()` with ON CONFLICT.
- `.not().in()` syntax: no quotes inside parens —
  `'(completed,cancelled)'`, not `'("completed","cancelled")'`.
- Respond in < 2 seconds (Facebook timeout).
- Intent `'other'` → AI `chat()` fallback, never complaint handler.
- Primary debug source: Supabase `webhook_error_log` table.
- Quick Reply title ≤ 20 chars, ≤ 13 buttons (Facebook silently
  drops violations). Buttons → `sendTextWithQuickReplies()`, never
  `sendText()`. `messaging_type: 'RESPONSE'` in every payload.
- Media messages bypass AI: static reply + ops task.

## Gotchas

- `next/image`: always `width`/`height` or `fill`.
- Supabase `createClient` differs server/client/middleware — match
  the existing pattern in the file you are editing.
- `public/` assets: do not delete or reorganize without approval.
- 8hr shift = `'full_day'` (9AM–5PM), not `'morning'`.
- Team pricing = headcount × full price (20% discount is REMOVED).
- `conversation_state = 'closed'` is terminal — always create a new
  `service_request`, never reuse.
- Prices: see `CLAUDE_BUSINESS_SPEC.md` / admin pricing. Old prices
  (45,000 / 65,000 / 100,000 / 140,000) are retired — never
  reactivate. Do not invent prices.

## Deletion thresholds

- Single-file deletion > 100 lines → flag for human review.
- Total change deletion > 300 lines → STOP, escalate.

## Specs

Feature specs live at `.spec/current/[feature-slug]/` with
`SPEC.md` (must include a PRESERVE section: routes/UI/schema that
must not change), `PROTECTIONS.md`, batch prompts and handoffs.
If a PRESERVE item must change, split into a separate spec.
Active spec: feedback-system
(`.spec/current/feedback-system/B-PROMPT.md`).

## Subagents

- `@implementor` builds from a spec, worktree-isolated, never RED.
- `@reviewer` is read-only review: zone violations, logic errors,
  scope drift, deletion thresholds.
- Never combine implement + review in one invocation.

## Self-reflection

On every bug/finding, before fixing: tactical or systemic? Is there
a faster/better approach? Does the spec need pre-correction?

## Launch order

- Connecting the agent.myanants.com domain is the LAST launch step.
  Do it only after real workers/schedules are entered, payment
  numbers are digit-checked, and the Telegram webhook secret is
  rotated. Never connect the domain before those are done.
