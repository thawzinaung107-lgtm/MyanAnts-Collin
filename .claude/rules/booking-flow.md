---
paths:
  - "lib/booking-engine.ts"
  - "app/admin/bookings/**"
---
# Booking Flow Protection

## Deduplication
- SELECT first, INSERT only if not exists
- Key: psid + message_id + timestamp window
- Never upsert on service_requests table

## State Transitions
- conversation_state column tracks progression
- collected_fields_json accumulates progressive info
- ai_reply_count caps AI re-prompt loops (prevents infinite)

## SMS Trigger Points
- Booking confirmed: SMS trigger
- Booking cancelled: SMS trigger
- Status change logged in booking_status_log

## Worker Assignment
- Happens AFTER booking confirmed (not during collection)
- See worker-assignment.md for algorithm rules
