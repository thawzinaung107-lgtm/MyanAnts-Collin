---
paths:
  - "app/admin/assignments/**"
  - "app/admin/components/AssignWorkerPanel.tsx"
---
# Worker Assignment Protection

## Info Gating (Stage 1/2/3)
- Stage 1: collect customer address + service type
- Stage 2: collect preferred time window + special requirements
- Stage 3: confirm pricing + assignment
- NEVER skip stages (even for returning customers)
- NEVER reveal pricing before Stage 2 complete

## Assignment Algorithm
- Audit-logged on every assignment
- Manual override requires admin role + reason field
- Auto-assign disabled by default (RED zone)

## Rebook Handling
- lib/claude.ts handleRebookIntent(): last booking prefill
- Stage gates still apply (cannot skip Stage 2 even on rebook)
- Price recalculated (not inherited from last booking)
