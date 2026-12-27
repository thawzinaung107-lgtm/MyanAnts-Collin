# MyanAnts Agent — CLAUDE.md

**Read `AGENTS.md` first — it is the single source of truth.**
Workflow, coding rules, webhook rules, and deploy policy live there.
This file also provides architecture pointers.

On `feature/dev-bootstrap`, read relevant files, implement the requested
change, run `npx tsc --noEmit` and `npm run build`, and report concisely.
See `AGENTS.md` for the limited approval gates and staging deploy policy.

## Project

- MyanAnts Home Service Messenger Booking Bot
  (`agent.myanants.com`)
- Next.js 14 (App Router) + TypeScript + Tailwind + Supabase +
  Vercel + Anthropic Claude API
- AI-intent-driven (NOT a state machine)
- Facebook App: MyanAnts Booking (ID 2160271798100274),
  Development mode
- Dev copy: `~/workspace/myanants-agent` on the VPS, Node 22,
  dev server port 3000 (see AGENTS.md → Environment)

## Architecture map

- Main webhook: `app/api/messenger/webhook/route.ts`
  (preserve the guard layer and webhook rules in `AGENTS.md`)
  - `handleEvent()` → `handleFreeText()` / `handleQuickReplyPayload()`
  - `handleBookingIntent()` — sequential field collection +
    validation + confirm card
  - `handleRebookIntent()` — last booking prefill
- AI: `lib/claude.ts` — `extractBookingIntentFromHistory()`,
  `BookingIntent`, `MESSENGER_SYSTEM_PROMPT`
- Send helpers: `lib/messenger.ts` — `sendText()`,
  `sendTextWithQuickReplies()`, `TEMPLATES`
- Business logic: `lib/booking-engine.ts` — `calculatePrice()`,
  `createBooking()`, `SHIFT_TIMES`, `effectiveServicePrice()`
- DB state: `service_requests`
  (`conversation_state`, `collected_fields_json`, `ai_reply_count`)

## Reference files

- `AGENTS.md` — rules (authoritative)
- `CLAUDE_BUSINESS_SPEC.md` — business spec: pricing detail, worker
  flow, schema, Viber bot spec. Read before business-logic work.
- `.spec/current/` — active feature specs (feedback-system now)
