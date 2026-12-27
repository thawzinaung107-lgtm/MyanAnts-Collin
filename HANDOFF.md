# MyanAnts — Agent Handoff (2026-12-26)

Read `AGENTS.md` first. It is the single source of truth for GREEN / YELLOW / RED zones.
This file is only the current state and the next tasks. If this file and AGENTS.md disagree, AGENTS.md wins.

## Where things are

- Canonical copy: `/home/agent/workspace/myanants-agent` on VPS 78.18.44.192, user `agent`
  (always use absolute paths; a root terminal's `~` is the wrong home)
- Repo: `thawzinaung107-lgtm/MyanAnts-Collin`
- Branch: feature/dev-bootstrap for work; main merged+pushed 2026-12-27 (ab89b97). Merge to main only at owner word..
- Latest commit: `2034149` — human-like Telegram bot with AI-down deterministic fallback
- Staging: https://myanants-staging.vercel.app (auto-deploys on push to `feature/dev-bootstrap`)
- DEV Supabase project ref: `rawaipcpefqvgpjxffjs` (the CLI may label it "production" — the ref is what matters)
- Telegram bot: `@myanantshelpui_bot`, webhook points at staging, `allowed_updates` must include `callback_query`
- Production: staging-as-production (Singapore Supabase aetzgclmriufwvvbhzoy). Domain agent.myanants.com is the LAST launch step — only after real workers/schedules, payment-number check, Telegram secret rotation.

## Rules that must not break

- GREEN: proceed + verify + commit + report. Migration drafting/local test is GREEN.
- YELLOW: draft on branch + owner review before merge/apply. Applying/pushing migrations is YELLOW.
- RED: stop and ask — webhook guard, pricing, auth, RLS, production, deploy.
- Bot voice: female Burmese (ကျွန်မ / ရှင် / နော် / ပါ), Burmese Unicode, never Zawgyi.
- Field order: service → date → shift → township → address → bus_stop → name → phone (phone last).
  Returning customers with name/phone on file skip those two questions.
- Prices (MMK): 3hr Standard 50,000 / 3hr VIP 75,000 / 8hr Standard weekday 110,000,
  weekend 135,000 / 8hr VIP 160,000 / urgent +15,000 / Saturday 3hr weekend fee +10,000.
  Never invent a price; DB pricing is the source.
- Secrets never go in chat, commits, or reports. Report env var names / presence only.
  Values live in `.env.local` on the VPS and in Vercel staging env.
- `supabase/dev-seed/` (test workers) is DEV-only and untracked. Never commit it, never seed production.
  `AGENTS.md.bak-20261224` / `CLAUDE.md.bak-20261224` are untracked backups. Leave them alone.
- App AI (OpenAI gpt-5.6-sol intent primary, Xpiki fallback/chat) is separate from the coding
  agent's provider. AI quota exhaustion must never silence the bot — deterministic fallback
  (`lib/telegram-fallback.ts`) keeps booking moving.
- Messenger real connection is LATER (owner decision). MVP priority: Telegram bot + DB management.

## Verified state (2026-12-26)

- Telegram booking works end to end on staging: inline buttons (service/date/shift),
  acknowledgement + next-question phrasing, typing indicator, non-text reply with buttons,
  AI-down fallback. Playwright synthetic tests 32/32, tsc/lint/build pass.
- Live test booking `MA-20261228-001`: 2026-12-28, noon shift, 50,000 MMK,
  `pending_assignment`, payment `pending_verification` (verified in DEV DB).
- Dashboard payment flow exists: booking detail → PaymentConfirmCard (channel + ref) →
  `payment_status: confirmed`. Worker assignment is blocked until payment is confirmed.

## Next tasks (in order)

### 1. Typed date parsing (YELLOW)
Live test gap: user typed "30 ရက်နေ့လိုချင်တာ" and the bot re-asked the date; the recorded
date came from a button tap. Date buttons only cover today/tomorrow/day-after, so typed
future dates must parse in `lib/telegram-fallback.ts`:
- Formats: "30 ရက်", "30 ရက်နေ့", "၃၀ ရက်" (Burmese numerals), "December 30", "30/12"
- If the day already passed this month, roll to next month (e.g. on Dec 30, "5 ရက်" = Jan 5)
- Past/impossible dates: politely re-ask
- On success, confirm in full: "ဟုတ်ကဲ့ရှင့်၊ 30 December 2026 (Wednesday) မှတ်ထားပေးပါမယ်ရှင်"
- Add synthetic tests: typed date continues the flow + month rollover

### 2. Payment info in Telegram + payment-confirmed notification (YELLOW)
- Telegram confirmation card has no payment instructions. Messenger's card has them
  (MMQR / KBZ / CB / AYA + prepaid note, hardcoded in `app/api/messenger/webhook/route.ts`).
  Extract to one shared constant used by both channels; do not duplicate account numbers.
  Owner must verify the account numbers before production.
- After booking confirm, tell the customer to send a payment screenshot or ref number.
- When ops confirms payment in the dashboard, notify the customer on Telegram
  ("ငွေလက်ခံရရှိပါပြီရှင်") if the booking came from Telegram. Notification failure must
  not block payment confirmation — log only.
- Add synthetic tests for both.

### 3. DB management (owner to pick first item)
Candidates: booking list/assign flow polish, worker schedule management, payment queue view.
Ask the owner which one first; do not guess.

### Blocked — production merge/deploy (RED)
Owner approved merge + production deploy in principle, but it is BLOCKED until confirmed:
production Vercel project/domain ownership (`agent.myanants.com`), production Supabase ref,
which dev-bootstrap migrations belong in production, and rotating the staging Telegram
webhook secret. Test-worker seed must never reach production. Do not attempt until the
owner confirms each item.

## Verify before reporting done

```bash
cd /home/agent/workspace/myanants-agent
git branch --show-current        # must be feature/dev-bootstrap
npx tsc --noEmit
npm run lint
npm run build
# synthetic tests: see tests/telegram-webhook.synthetic.spec.ts
git log --oneline -3
git status --short
```

Report shape: zone, what changed (files), test results, commit hash, push state,
anything blocked — in Burmese, short. Production untouched must be stated explicitly.
