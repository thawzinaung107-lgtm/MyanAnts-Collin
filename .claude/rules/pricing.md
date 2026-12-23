---
paths:
  - "app/admin/pricing/**"
  - "lib/booking-engine.ts"
---
# Pricing Logic Protection (May 2026 active)

## Current Active Pricing
- Standard 3hr = 50000, VIP 3hr = 75000
- All-Day Standard 8hr weekday = 110000, weekend = 135000
- All-Day VIP 8hr = 160000
- Addons: Tools 15000, Chemicals 25000, Full Pro-Kit 35000
- Survey 35000, Urgent Fee 15000, Public Holiday Fee 15000
- 2-person discount: REMOVED (linear headcount × full rate)

## Rules
- Any price change requires reason field (audit log requirement)
- Audit log entry auto-created on every change
- Old prices (45000/65000/100000/140000) NEVER reactivate
- calculatePrice() in lib/booking-engine.ts is source of truth
- effectiveServicePrice() handles overrides

## Pricing Change Protocol
1. Update via /admin/pricing UI (not direct DB edit)
2. Provide reason (min 10 chars)
3. Verify audit log row created
4. Customer-facing rate sheet updated
