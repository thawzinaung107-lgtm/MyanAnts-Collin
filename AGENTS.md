# AGENTS.md — MyanAnts Agent Rules

> Single source of truth for any AI agent working on this codebase.
> Read this entirely before starting. `CLAUDE.md` points here; if they
> ever conflict, this file wins.
>
> On `feature/dev-bootstrap`, implement requested dev/staging work directly,
> preserve the technical safeguards below, verify it, and report concisely.

## Project

- **App**: MyanAnts Booking Agent (`agent.myanants.com`) — Facebook
  Messenger AI booking bot for Myanmar home-service customers
  (cleaning, deep clean, renovation, repair)
- **Stack**: Next.js 14 (App Router) + TypeScript + Tailwind CSS +
  Supabase + Vercel + Anthropic Claude API
- **Architecture**: AI-intent-driven (NOT a state machine).
  Webhook → intent extraction → field collection → confirm → booking
- **Owner**: Collin (Aung Paing). Only Collin merges to `main`.
  Staging deploys are allowed when explicitly requested; production
  deploys and the production domain require explicit approval.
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
  The linked CLI project is the **dev** project. Staging currently uses
  the Singapore production Supabase project (`aetzgclmriufwvvbhzoy`):
  staging actions can affect live data. Verify targets before acting.

## Commands

```bash
npm ci                  # install (ci, not install)
npm run dev -- -H 127.0.0.1 -p 3000
npx tsc --noEmit        # required verification for code changes
npm run build           # required verification for code changes
npm run lint            # run when relevant
```

## How to work (the fast path)

1. Check `git status` and read the files relevant to the task.
2. Implement normal edits, bug fixes, and refactors directly on
   `feature/dev-bootstrap`, preserving the safeguards below.
3. For code changes run `npx tsc --noEmit` and `npm run build` before
   finishing. Run relevant tests and check UI changes as appropriate.
4. Report the changes and verification concisely. Use ordinary Git commits
   on `feature/dev-bootstrap` when requested or appropriate; no per-task
   backup branch is required.

## Approval gates and safety

Ask before production deploys or touching `agent.myanants.com`, schema or
migration changes on live Supabase, destructive operations (including
`rm -rf`, dropping tables or data, and force push), or installing new npm
packages. Never run `git reset --hard` or `git checkout --`; never rebase
`main` or retroactively edit an applied migration. Only the owner merges
to `main`.

Bot routes, booking logic, pricing, admin, authentication, and middleware
can be edited directly for the requested task on `feature/dev-bootstrap`.
Preserve the guard layer: echo, deduplication, media bypass, max-turns,
and hard-mute protections in webhook handlers. Preserve security controls,
the authoritative pricing and payment rules, and the webhook rules below;
test changes that affect them. Never put env file values or secrets in chat
or commits. Take care with live tokens and production data.

## Deploy

When explicitly asked to deploy to `myanants-staging.vercel.app`, deploy
directly to staging; a separate preview-then-alias approval gate is not
required. Verify the linked project and environment targets first, and
check the deployed staging endpoints afterward. Staging uses the live
Supabase project noted above, so avoid destructive tests or live-data changes.

Production deploys and changes or aliases to `agent.myanants.com` require
explicit approval. Never run `npx vercel --prod`. Webhooks need Deployment
Protection OFF; verify the setting and environment targets before deploying.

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
- `public/` assets: avoid unrelated deletion or reorganization.
- 8hr shift = `'full_day'` (9AM–5PM), not `'morning'`.
- Team pricing = headcount × full price (20% discount is REMOVED).
- Payment is prepay only; preserve the existing payment requirements.
- `conversation_state = 'closed'` is terminal — always create a new
  `service_request`, never reuse.
- Prices: see `CLAUDE_BUSINESS_SPEC.md` / admin pricing. Old prices
  (45,000 / 65,000 / 100,000 / 140,000) are retired — never
  reactivate. Do not invent prices.

## Specs

Feature specs may live at `.spec/current/[feature-slug]/`; use them when
relevant. Small tasks do not require a spec or PRESERVE boilerplate.
Active spec: feedback-system
(`.spec/current/feedback-system/B-PROMPT.md`).

## Subagents

- `@implementor` builds from a spec in an isolated worktree when delegated.
- `@reviewer` performs a read-only review for safety, logic, and scope.
- Never combine implement + review in one invocation.

## Launch order

- Connecting the agent.myanants.com domain is the LAST launch step.
  Do it only after real workers/schedules are entered, payment
  numbers are digit-checked, and the Telegram webhook secret is
  rotated. Never connect the domain before those are done.
