# MyanAnts Agent — CLAUDE.md

## Project
- MyanAnts Home Service Messenger Booking Bot
- Stack: Next.js 14 + Supabase + Vercel + TypeScript
- Path: ~/Documents/myanants-agent
- Domain: agent.myanants.com
- Facebook App: MyanAnts Booking (ID 2160271798100274), Development mode

## Architecture
- AI-intent driven (NOT state machine)
- Main webhook: app/api/messenger/webhook/route.ts
  - handleEvent() → handleFreeText() / handleQuickReplyPayload()
  - handleBookingIntent() — sequential field collection + validation + confirm card
  - handleRebookIntent() — last booking prefill
- AI: lib/claude.ts — extractBookingIntentFromHistory(), BookingIntent type, MESSENGER_SYSTEM_PROMPT
- Send helpers: lib/messenger.ts — sendText(), sendTextWithQuickReplies(), TEMPLATES
- Business logic: lib/booking-engine.ts — calculatePrice(), createBooking(), SHIFT_TIMES, effectiveServicePrice()
- DB state: service_requests (conversation_state, collected_fields_json, ai_reply_count)

## Reference Files
- CLAUDE.md — dev rules (auto-read every session)
- CLAUDE_BUSINESS_SPEC.md — full business spec (pricing detail, worker flow, schema, Viber bot spec). Read this file when building new features, changing business logic, or need pricing/policy reference.

## Deploy SOP
- NEVER use `npx vercel --prod`
- Always: `npx vercel --force` → test preview → `npx vercel alias [url] agent.myanants.com`
- PATH prefix: `export PATH="/opt/homebrew/opt/node@25/bin:$PATH"`
- Deployment Protection must be OFF for webhook projects
- Preview env vars must match Production (MESSENGER_VERIFY_TOKEN, MESSENGER_PAGE_ACCESS_TOKEN, ANTHROPIC_API_KEY)

## Bug Fix Protocol
1. **INVESTIGATE** — read ALL related files, find root cause, report findings. DO NOT change code yet.
2. **PLAN** — show which files/functions will change + what side effects to expect. Wait for approval.
3. **EXECUTE** — apply fix, run `npm run build`, if build fails auto-fix and iterate until pass.

Speed first — get it working, minor polish after. But NEVER skip Phase 1 (investigate).
Bug loop prevention is the #1 priority.

## Code Rules
- Optional chaining `?.` on ALL Supabase DB field access (NULL crash prevention)
- Female speech ONLY: ကျွန်မ / ရှင် / နော် / ပါ — NEVER ကျွန်တော် / ခင်ဗျ / ခင်ဗျာ
- Myanmar Unicode primary; English for technical terms only
- Normal numerals only (never subscript unicode like ₁₀)

## Messenger API Rules
- Quick Reply title: max 20 characters (longer = silently dropped by Facebook)
- Quick Reply buttons: max 13 per message (more = all buttons silently dropped)
- Buttons required: use `sendTextWithQuickReplies()` — NEVER `sendText()` for messages that need buttons
- `sendText()` = plain text only (name prompt, phone prompt, error messages)
- `messaging_type: 'RESPONSE'` required in all send payloads
- Media (image/audio/video/sticker): bypass AI, static reply + ops task

## Known Pitfalls (from past bugs — DO NOT repeat)
- Greeting message MUST use sendTextWithQuickReplies() with service buttons — sendText() = buttons invisible
- 8hr service shift = 'full_day' (9AM-5PM), NOT 'morning' — SHIFT_TIMES must have 'full_day' key
- Team pricing = headcount x full price, NO discount (old 20% discount removed)
- conversation_state 'closed' = terminal state — always create new service_request, never reuse
- THIS_SAT on Saturday = today (delta 0), not next Saturday
- Deep cleaning / renovation / home repair = survey branch (30,000 ks fee), NOT part-time booking flow
- handleShiftSelection() must read team_size from collected_fields_json, NOT hardcode 1
- priceList template: no "20% discount" text — replaced with "headcount x full price"
- CONFIRM_BOOKING| payload = REMOVED (dead code), use CONFIRM_PAY only
- Add-on buttons must show for package customers too (add-on = extra charge, not covered by package)

## Webhook Infrastructure Pitfalls (from production bugs — NEVER repeat)
- Vercel serverless: NEVER use void/fire-and-forget — must await before response or Vercel kills the task
- Supabase duplicate check: NEVER use .insert().select().maybeSingle() with ON CONFLICT — always SELECT first, then INSERT
- Supabase .not().in() syntax: NO quotes inside parentheses — wrong: '("completed","cancelled")' correct: '(completed,cancelled)'
- Preview env vars: MUST be set separately from Production — Production vars do NOT inherit to Preview
- Deployment Protection: MUST be OFF for webhook projects
- Intent 'other' fallback: route to AI chat() response, NEVER to complaint/handoff handler

## Pricing Reference
- 3hr Standard: 45,000 ks
- 3hr VIP: 65,000 ks
- 8hr Standard Weekday: 100,000 ks
- 8hr Standard Weekend/Holiday: 120,000 ks
- 8hr VIP: 140,000 ks
- Overtime: Standard 15,000/hr | VIP 22,000/hr
- Add-ons: Tools 12,000 | Chemicals 21,000 | Pro-Kit 30,000
- Urgent fee (same-day): 10,000 ks
- Team: headcount x full price (NO discount)
- Survey fee (deep clean/renovation/repair): 30,000 ks

## Shifts
- Morning: 9AM-12PM (3hr)
- Afternoon: 2PM-5PM (3hr)
- Full day: 9AM-5PM (8hr)

## Payment (COD မရ — prepay only)
- MMQR: MyanAnts Ygn (အသုံးအများဆုံး — Pay အားလုံးရ)
- KBZ Bank: 23151123900067901
- CB Bank: 0050600900026328
- AYA Bank: 40037925406

## Booking Flow (New Customer — 7 steps)
1. Greeting + service buttons (PSID lookup: old user = personalized, new user = generic)
2. Service type select (default 1 person, "2+" option for team)
3. Name (new user only, old user skip)
4. Phone (new user only, old user skip)
5. Date + confirm button (urgent/weekend fee auto-show)
6. Shift buttons (8hr = auto-skip to full_day)
7. Address + bus stop + confirm button
8. Confirm card (service + add-on + payment info in 1 card)

## Non-Booking Intents
- inquiry → price list
- job_apply → Viber 09 765 483 929 / Email ygnhr.myanants@gmail.com
- complaint → handoff + ops task
- status_check → DB lookup active bookings
- rebook → last booking prefill + date select
- deep_cleaning/renovation/repair → survey branch (30,000 ks)

## Guard Layer (DO NOT modify)
- Echo filter: sender_psid === page_id → skip
- Duplicate check: external_message_id UNIQUE
- Media bypass: static reply + ops task
- Max turns: ai_reply_count >= 6 → auto-handoff
- Hard mute: is_bot_paused = true → skip AI entirely
- Timeout: 30 min inactive → conversation reset

## Debug
- Primary: Supabase `webhook_error_log` table
- Vercel Hobby logs = unreliable, do not depend on
- `message_log` table = conversation history audit trail

## DO NOT
- DO NOT modify guard layer logic without explicit approval
- DO NOT use `npx vercel --prod` alone
- DO NOT install new npm packages without approval
- DO NOT create new files unless necessary — edit existing files
- DO NOT use nuclear git commands (checkout --, reset --hard)


---

## Path A Protection Additions (Apr 25 2026)

## Critical Production Features (regression-sensitive)

### Live Infrastructure
- agent.myanants.com: Facebook Messenger AI booking agent
- Deployment Protection MUST BE OFF (webhook will fail otherwise)
- Vercel Hobby logs unreliable: use webhook_error_log table as primary debug source

### Webhook Handler (app/api/messenger/webhook/route.ts)
- Vercel serverless: MUST AWAIT before response (never void fire-and-forget)
- Supabase duplicate check: SELECT-first-then-INSERT (not upsert, not maybeSingle with ON CONFLICT)
- Response must return within 2 seconds (Facebook timeout)
- webhook_error_log table = primary debug source
- Supabase .not().in() syntax: NO quotes inside parens (wrong: '("completed")', correct: '(completed)')
- Preview env vars MUST be set separately from Production (no inheritance)
- Intent 'other' fallback: route to AI chat() response, NEVER to complaint/handoff handler

### Pricing Table (May 2026 active, applied Apr 20 2026 production DB)
- Standard 3hr = 50000, VIP 3hr = 75000
- All-Day Standard 8hr weekday = 110000, weekend = 135000
- All-Day VIP 8hr = 160000
- Addons: Tools 15000, Chemicals 25000, Full Pro-Kit 35000
- Survey 35000, Urgent Fee 15000, Public Holiday Fee 15000
- 2-person 20 percent discount REMOVED: linear headcount × full rate
- Old prices (45000/65000/100000/140000) fully retired, NEVER reactivate

### Admin Features
- Pricing inline edit at /admin/pricing (P0.1 shipped Apr 20)
- Reason-required audit log on every pricing change
- Audit log entries NEVER deleted

### Business Logic
- Worker assignment Stage 1/2/3 info-gating (never skip stages)
- Viber bot info-gating (collect info BEFORE pricing reveal)
- System prompt: female voice "ကျွန်မ"
- Dynamic Myanmar timezone date injection

### P0 Sprint Status
- P0.1 Pricing Admin: SHIPPED Apr 20
- P0.2 SMS Templates V5: pending (copy-ready manual send)
- P0.3 SMS Sent Tracker: pending (hard gate)
- P0.4 Self-service Survey: pending (web form + 1hr SMS)
- P0.5 Pro-Kit Reposition (first-time only): pending
- P0.6 Edit Order addon: pending

---

## SPEC.md Requirements

Every spec MUST include PRESERVE section listing:
- Routes / UI / DB schema that must NOT change
- If PRESERVE item must change, split into separate spec

Backup branch at spec start:
  git checkout -b backup/pre-FEATURE-SLUG-DATE then git checkout -

Verification Shield at end of spec:
- npx tsc --noEmit passes
- npm run build passes
- Reviewer agent flags: 0
- Deletion count: under 100 lines per file, under 300 total
- PRESERVE items verified present
- Localhost webhook test (SELECT-first-INSERT verified)

---

## Subagent Workflow
- Reviewer: .claude/agents/reviewer.md (READ-ONLY, tools Read/Grep/Glob only)
- Implementor: TBD (cc-onee pattern to be replicated when P0 sprint stable)
- Never combine implement + review in same invocation

---

## Backup Branch Discipline
- ~/.claude/settings.json SessionStart hook auto-creates backup/pre-session-TIMESTAMP
- Verify before destructive work: git branch | grep backup

---

## Deletion Thresholds (enforced by reviewer subagent)
- Single file over 100 line deletion: mandatory human review flag
- Total PR over 300 line deletion: STOP and escalate
- Apr 13 2026 incident: CLAUDE.md overwrite 668 to 112 lines, pre-git-init (no rollback)

---

## Self-Reflection Rule (locked Apr 24 2026)
Every bug/finding requires 3 questions BEFORE fix-forward:
1. Tactical vs systemic? If systemic, revise upstream commits
2. Alternative faster/better approach? (parallel ship, shared extract, scope re-order)
3. SPEC/plan weakness pre-correction in pending items?

---

## Deploy Safety
- Deployment Protection OFF verify before every deploy
- Preview env vars separate from Production
- Webhook test payload run after every deploy
- NEVER retroactively edit applied migrations
