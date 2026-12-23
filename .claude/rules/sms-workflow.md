---
paths:
  - "app/admin/bookings/sms-actions.ts"
  - "app/admin/bookings/[id]/SmsConfirmModal.tsx"
---
# SMS Workflow Protection

## Current State (Apr 2026)
- Manual-send queue active
- Template V5: pending (P0.2)
- Sent tracker gate: pending (P0.3)

## When P0.2 Ships
- Never hardcode SMS content in component
- All templates defined in lib/sms/templates.ts
- Variable interpolation only (no literal text in calling code)

## When P0.3 Ships
- Booking cannot progress to next stage without SMS sent confirmation
- sms_sent_at timestamp required on service_requests row
- Hard gate: no bypass even for admin

## Audit
- Every SMS send: log recipient, template id, content, timestamp
- Failed sends: retry with exponential backoff, max 3
