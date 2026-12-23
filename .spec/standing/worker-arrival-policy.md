# Worker Arrival Policy — MyanAnts Operations

**Status:** Standing policy — locked at MyanAnts Agent go-live (Apr 30 2026)
**Owner:** Operations Manager Mayu (current role-holder Apr 30 2026 ; future role-holders inherit)
**Code reference:** `app/admin/actions.ts:1014-1170`

## Roles

| Role | Responsibility |
|------|----------------|
| Worker | Arrive at customer site at scheduled shift start time |
| Customer | Confirm worker arrival via SMS reply or phone call |
| Operations admin | Click "Worker ရောက်ပြီ" button in admin panel based on confirmation |
| Operations Manager (Mayu) | Sole authority to reverse incorrectly applied fines |

## Trigger Definition: When to Click "Worker ရောက်ပြီ"

The Operations admin clicks the arrival button when ONE of these conditions is met:

1. **Customer SMS reply** — Customer replies to MyanAnts SMS confirming worker arrival
2. **Customer phone call** — Customer calls MyanAnts office (09767088606 or 09765633918) confirming arrival
3. **Worker phone call** — Worker calls office reporting arrival, AND customer reachable for verification (call customer back)

The arrival timestamp written to `worker_shifts.arrived_at` is the timestamp of the BUTTON CLICK, not the actual physical arrival time. Admins must click promptly upon confirmation to keep the recorded arrival time as accurate as possible.

## Trigger Definition: When to Click "No-Show"

The Operations admin clicks the no-show button when:

1. **Customer reports worker absent** AND scheduled time has passed by 60+ minutes
2. **Worker uncontactable** for 60+ minutes after scheduled shift start
3. **Worker explicitly cancels last-minute** without replacement worker available

## Fine Logic (Existing Code — DO NOT change without policy update)

| Condition | Fine | Code reference |
|-----------|------|----------------|
| Late arrival (>30 min after scheduled shift start) | 2,000 ks | `actions.ts:1062-1063` |
| No-show | 10,000 ks | `actions.ts:1133, :1152` |

The 30-minute threshold is hardcoded at `actions.ts:1062`. Tier-specific or per-worker exceptions are NOT supported.

## Clock-Start Reference

The "scheduled time" used for late/on-time calculation comes from `scheduledAtFromBooking(serviceDate, shift)` at `actions.ts:1014-1017`:
- Morning shift: 09:00 Asia/Yangon (UTC+6:30, no DST)
- Noon shift: 14:00 Asia/Yangon

Reschedule events that don't update `bookings.service_date` or `bookings.shift` are NOT reflected in scheduled time. Operations admins must update those fields before any reschedule confirmation.

## Customer Communication

- Customer receives SMS at booking confirmation with scheduled time
- Customer receives reminder SMS 1 hour before shift start (existing automation)
- Customer SHOULD reply to confirm arrival ; if no reply, admin calls customer
- Office phones for customer-initiated confirmation: 09767088606, 09765633918

## Disputes & Reversal Authority

If a fine is applied incorrectly:

1. Operations admin documents the case in `bookings.notes` with timestamp + customer name + worker name
2. **Operations Manager (Mayu) reviews within 24 hours** — sole authority to approve reversal
3. Regular admins do NOT have unilateral reversal authority — escalation required
4. If reversal approved: Operations Manager performs manual UPDATE on `worker_shifts` row OR booking-level adjustment via Supabase SQL Editor (project: bjlqncedpbcoammqturn)
5. Pattern: log all reversals in dedicated note for future Partner App auto-detection rule learning

## Future State (Partner App — separate ship cycle)

The Partner App (mobile app for workers) will replace manual admin button-click with:
- Worker self-check-in via app (GPS + manual confirm)
- Customer confirmation via SMS reply parsed by webhook
- Auto-no-show detection: cron job after `scheduled_at + 90 min` if no `arrived_at` recorded
- Reversal authority unchanged (still Operations Manager only)

This SPEC documents CURRENT manual policy. Partner App SPEC is future scope.

## Change History

- **Apr 30 2026** — Initial policy documented (MyanAnts Agent go-live, Bug 8 resolution)
