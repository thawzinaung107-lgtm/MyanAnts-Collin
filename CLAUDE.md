# MyanAnts Agent — CLAUDE.md

**Read `AGENTS.md` first — it is the single source of truth.**
Zones, workflow, coding rules, webhook rules, and deploy policy all
live there. This file only adds architecture pointers.

Short version: GREEN = do it freely and verify; YELLOW = draft on a
branch and flag it; RED = stop and ask. Never deploy.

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
  (RED zone — read freely, change only with owner approval)
  - `handleEvent()` → `handleFreeText()` / `handleQuickReplyPayload()`
  - `handleBookingIntent()` — sequential field collection +
    validation + confirm card (YELLOW)
  - `handleRebookIntent()` — last booking prefill (YELLOW)
- AI: `lib/claude.ts` — `extractBookingIntentFromHistory()`,
  `BookingIntent`, `MESSENGER_SYSTEM_PROMPT` (prompt changes YELLOW)
- Send helpers: `lib/messenger.ts` — `sendText()`,
  `sendTextWithQuickReplies()`, `TEMPLATES`
- Business logic: `lib/booking-engine.ts` — `calculatePrice()`,
  `createBooking()`, `SHIFT_TIMES`, `effectiveServicePrice()`
  (pricing = RED)
- DB state: `service_requests`
  (`conversation_state`, `collected_fields_json`, `ai_reply_count`)

## Reference files

- `AGENTS.md` — rules (authoritative)
- `CLAUDE_BUSINESS_SPEC.md` — business spec: pricing detail, worker
  flow, schema, Viber bot spec. Read before business-logic work.
- `.spec/current/` — active feature specs (feedback-system now)
