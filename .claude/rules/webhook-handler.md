---
paths:
  - "app/api/messenger/webhook/**"
  - "lib/claude.ts"
  - "lib/messenger.ts"
---
# Webhook Handler Protection (Apr 13 2026 overwrite incident origin)

## Serverless Discipline
- Vercel serverless: MUST await async operations before returning response
- Never void fire-and-forget: Vercel kills the task on response
- Response deadline: 2 seconds (Facebook Messenger timeout threshold)

## Duplicate Detection
- SELECT-first-then-INSERT pattern (never upsert, never insert().select().maybeSingle())
- Check service_requests by psid + message_id before insert

## Error Logging
- ALL errors MUST write to webhook_error_log table
- Vercel Hobby logs unreliable: webhook_error_log is primary debug source

## Deployment Config
- Deployment Protection MUST remain OFF
- Preview env vars set separately from Production (no inheritance)

## Intent Routing
- Intent 'other' falls back to AI chat() response
- NEVER route 'other' to complaint/handoff handler
