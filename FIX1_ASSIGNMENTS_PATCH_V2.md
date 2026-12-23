# FIX 1 — Assignments Page Patch V2 (Exact Code Fix)

## Context
Assignments page build ပြီးပြီ။ Visual review ပြီး issues ၆ ခု တွေ့။ ဒီ prompt = exact file paths + exact code fix။

## Safety Rules
- ALWAYS localhost test before deploy
- No nuclear git — targeted fixes only
- All DB field access use ?. optional chaining
- git diff ပြပြီးမှ confirm

## Project Path
`~/Documents/myanants-agent/`

---

## PATCH 1: Worker Double-Booking Bug 🔴 CRITICAL

### File: `lib/auto-assign.ts` → `autoAssignWorker()` function

### Root Cause:
Same-shift assigned worker ကို candidate list ထဲက exclude မလုပ်ဘူး။ `hasSameShift` check က bonus score (+5) အဖြစ်ပဲ ထားတာ — filter အဖြစ် မသုံးထား။ Worker ကို same shift မှာ assign ပြီးသား ဖြစ်ပေမဲ့ score ranking top ဆိုရင် suggest ပြန်ပြနေတယ်။

### Exact Fix:

`autoAssignWorker()` function ထဲ STEP 2 (filter tier) ပြီးတဲ့နောက်မှာ — STEP 3 (scoring) မတိုင်ခင်မှာ — same-shift exclude filter ထည့်:

```typescript
// STEP 2.5: EXCLUDE workers already assigned to same shift on same date
// ← ဒီ block ကို STEP 2 (tier filter) ပြီးတဲ့ ဆက်တိုက်ထည့်
const availableForShift = tierFiltered.filter(w => {
  const workerBookingIds = currentAssignments.get(w.id) ?? []
  const hasConflict = workerBookingIds.some(bId => {
    const existingBooking = dateBookings.find(x => x.id === bId)
    return existingBooking?.shift === booking.shift
  })
  return !hasConflict  // conflict ရှိရင် exclude
})

// Empty check — available worker မရှိရင် early return
if (availableForShift.length === 0) {
  return {
    workerId: null,
    workerName: null,
    score: 0,
    reason: 'No worker available for this shift',
    breakdown: [],
  }
}
```

ပြီးရင် STEP 3 (scoring loop) မှာ `tierFiltered` ကို `availableForShift` နဲ့ replace:

```typescript
// STEP 3: Score — ⚠️ tierFiltered → availableForShift ပြောင်း
const scored = availableForShift.map(w => {
  // ... existing scoring logic ...
})
```

### ALSO FIX — Scoring ထဲ `hasSameShift` bonus ကို remove:

Scoring loop ထဲမှာ ရှိတဲ့ ဒီ block ကို ဖျက်ပါ (STEP 2.5 မှာ exclude ပြီးသားဆိုတော့ bonus check redundant ဖြစ်ပြီ):

```typescript
// ❌ DELETE THIS BLOCK — no longer needed
const hasSameShift = workerBookingIds.some(bId => {
  const b = dateBookings.find(x => x.id === bId)
  return b?.shift === booking.shift
})
if (!hasSameShift) {
  score += 5
  breakdown.push({ label: 'Shift available', points: 5 })
}
```

### Test:
1. Worker A ကို morning shift assign ပြီးသား → same morning shift unassigned booking မှာ Worker A suggest မပေါ်ရ
2. Worker B (free) ကို suggest ပြရမယ်
3. All workers same shift busy → "No worker available" ပြရမယ်
4. `npm run build` — 0 errors

---

## PATCH 2: Alert Banner Typo 🔴 QUICK FIX

### File: `app/admin/assignments/AssignmentsClient.tsx`

### Fix:
```bash
# Find and verify
grep -n "မရှေသး" app/admin/assignments/AssignmentsClient.tsx

# Replace
sed -i '' 's/မရှေသး/မရှိသေး/g' app/admin/assignments/AssignmentsClient.tsx
```

OR if prefer manual edit — find "မရှေသး" → replace with "မရှိသေး"

### Test:
- Page load ပြီး unassigned booking ရှိရင် alert banner text "worker မရှိသေး" ပြရမယ်

---

## PATCH 3: Unassigned Row Amber Tint 🟡

### File: `app/admin/assignments/AssignmentsClient.tsx`

### Fix:
Table row render ထဲ — `<tr>` or `<TableRow>` component ရဲ့ className မှာ conditional ထည့်:

ပထမ grep ပြီး row render pattern ရှာ:
```bash
grep -n "<tr\|<TableRow\|className.*row" app/admin/assignments/AssignmentsClient.tsx | head -20
```

ပြီးရင် unassigned row ရဲ့ className ထဲ ထည့်:

```tsx
// Condition — ဒီ ၂ ခု ထဲက codebase မှာ ဘယ်ဟာသုံးထားလဲ စစ်ပြီး ကိုက်တာ သုံး:
// Option A: status-based
booking.status === 'pending_worker' && 'bg-amber-50/30'
// Option B: worker assignment-based  
!booking.worker_id && 'bg-amber-50/30'
```

### Test:
- Pending Worker status row = subtle amber tint visible
- Assigned/Completed rows = no tint

---

## PATCH 4: Column Header "ဝန်ဆောင်မှု" → "SERVICE" 🟡

### File: `app/admin/assignments/AssignmentsClient.tsx`

### Fix:
```bash
grep -n "ဝန်ဆောင်မှု" app/admin/assignments/AssignmentsClient.tsx
```
ရလာတဲ့ line ထဲ "ဝန်ဆောင်မှု" → "SERVICE" replace

### Test:
- Table headers အကုန် English ညီနေရမယ်

---

## PATCH 5: Calendar Hidden Input Fix 🟡

### File: `app/admin/assignments/AssignmentsClient.tsx`

### Fix:
📅 icon click ပြီး native date picker reliable open ဖြစ်အောင်:

```bash
grep -n "calendar\|type.*date\|showPicker\|dateInput" app/admin/assignments/AssignmentsClient.tsx | head -10
```

Hidden input ref ကို click/showPicker() call ထားတာ ရှိရင်:

```tsx
// Existing pattern စစ် — showPicker() support ရှိရင် ဒီအတိုင်း OK
// showPicker() support မရှိတဲ့ browser အတွက် fallback:
const handleCalendarClick = () => {
  const input = dateInputRef.current
  if (input) {
    try {
      input.showPicker()  // Modern browsers
    } catch {
      input.click()  // Fallback
    }
  }
}
```

### Test:
- 📅 icon click → date picker open ဖြစ်ရမယ်
- Date select ပြီး → page update

---

## PATCH 6: Completed Rows Collapse (OPTIONAL) 🟢

### Skip for now — Phase 8-10 ပြီးမှ consider

---

## Execution Order

```
PATCH 1 (Worker suggest — lib/auto-assign.ts) → npm run build → test
  ↓
PATCH 2 (Typo — AssignmentsClient.tsx) → npm run build → test
  ↓
PATCH 3 (Amber tint — AssignmentsClient.tsx) → npm run build → test
  ↓
PATCH 4 (Headers — AssignmentsClient.tsx) → npm run build → test
  ↓
PATCH 5 (Calendar — AssignmentsClient.tsx) → npm run build → test
  ↓
localhost visual verify → screenshot
```

## After All Patches
- `npm run build` — 0 errors
- Screenshot ရိုက်ပြီး verify report ပြန်ပေး
- git diff --stat ပြ
- ပြီးရင် Fix 2 (Workers page) ဆက်သွား
