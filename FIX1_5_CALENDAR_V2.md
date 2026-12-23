# FIX 1.5 V2 — Calendar Date Range

Read CLAUDE.md first. If this task takes more than 15 minutes, run /compact.

## WHAT THIS DOES
- Preset range buttons: ဒီနေ့ / ဒီအပတ် / ဒီလ
- ← → arrows: mode-aware (day/week/month shift)
- Multi-day table view with date group headers
- Server-side range query (Supabase)

## FILES
1. `app/admin/assignments/page.tsx` — server query change
2. `app/admin/assignments/AssignmentsClient.tsx` — UI changes

## PRIORITY ORDER
page.tsx first (exact changes) → AssignmentsClient second (investigate then edit)

---

## FILE 1: page.tsx — EXACT CHANGES (copy-paste safe)

### Change 1: searchParams type

FIND:
```
  searchParams: { date?: string }
```
REPLACE:
```
  searchParams: { date?: string; start?: string; end?: string }
```

### Change 2: date → start/end calculation

FIND:
```
  const today = new Date().toISOString().split('T')[0]
  const date = searchParams.date ?? today
```
REPLACE:
```
  const today = new Date().toISOString().split('T')[0]
  const start = searchParams.start ?? searchParams.date ?? today
  const end = searchParams.end ?? searchParams.date ?? today
```

### Change 3: Supabase query range

FIND:
```
      .eq('service_date', date)
```
REPLACE:
```
      .gte('service_date', start)
      .lte('service_date', end)
```

### Change 4: Props — pass start + end

FIND:
```
      date={date}
```
REPLACE:
```
      start={start}
      end={end}
```

page.tsx changes = ဒီ ၄ ခုပဲ။ Build test ပြီးမှ File 2 ဆက်။

---

## FILE 2: AssignmentsClient.tsx — INVESTIGATE THEN EDIT

### Step A: INVESTIGATE (mandatory — report before editing)

```bash
# 1. Props type/interface — ဘယ်မှာ define ထားလဲ
grep -n "date.*string\|Props\|interface.*{" app/admin/assignments/AssignmentsClient.tsx | head -20

# 2. `date` variable — ဘယ်နှစ်နေရာ reference လုပ်ထားလဲ
grep -n "\bdate\b" app/admin/assignments/AssignmentsClient.tsx | head -30

# 3. Table row render — booking row ဘယ်လို map ထားလဲ
grep -n "bookings.*map\|\.map.*booking\|renderRow" app/admin/assignments/AssignmentsClient.tsx | head -10

# 4. Stats cards — ဘယ် line မှာလဲ
grep -n "stats\|Stats\|ဒီနေ့ Jobs\|Total\|Assigned\|Unassigned\|Workers Free" app/admin/assignments/AssignmentsClient.tsx | head -15

# 5. Shift divider — ဘယ်လို group ထားလဲ
grep -n "shift\|morning\|noon\|divider\|separator\|colSpan" app/admin/assignments/AssignmentsClient.tsx | head -15

# 6. File total lines
wc -l app/admin/assignments/AssignmentsClient.tsx
```

Report ALL findings. Then proceed with edits.

### Step B: Props type change

Investigate result ထဲ props type/interface ရှာတွေ့ပြီးရင်:

- `date: string` ကို ဖယ်
- `start: string` + `end: string` ထည့်
- Same location, same pattern

### Step C: Backward compatibility

Component function ထိပ်ဆုံး (props destructure ပြီးတာနဲ့) ထည့်:

```tsx
// Backward compat — existing code "date" reference အကုန် intact ဖြစ်ဖို့
const date = start
const isSingleDay = start === end
```

⚠️ CRITICAL: Investigate step 2 result ကို ကြည့်ပြီး `date` usage points အကုန် verify. `const date = start` ဖြင့် cover ဖြစ်ကြောင်း confirm ပြီးမှ ဆက်

### Step D: Helper functions

Component file ရဲ့ function/component OUTSIDE (top-level) မှာ ထည့်:

```tsx
type ViewMode = 'day' | 'week' | 'month'

function getWeekRange(refDate: string): { start: string; end: string } {
  const d = new Date(refDate + 'T00:00:00')
  const day = d.getDay()
  const diffToMon = day === 0 ? -6 : 1 - day
  const monday = new Date(d)
  monday.setDate(d.getDate() + diffToMon)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  return {
    start: monday.toISOString().split('T')[0],
    end: sunday.toISOString().split('T')[0],
  }
}

function getMonthRange(refDate: string): { start: string; end: string } {
  const d = new Date(refDate + 'T00:00:00')
  const first = new Date(d.getFullYear(), d.getMonth(), 1)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return {
    start: first.toISOString().split('T')[0],
    end: last.toISOString().split('T')[0],
  }
}

function detectMode(s: string, e: string): ViewMode {
  if (s === e) return 'day'
  const diff = (new Date(e + 'T00:00:00').getTime() - new Date(s + 'T00:00:00').getTime()) / 86400000
  if (diff <= 7) return 'week'
  return 'month'
}
```

NOTE: `offsetDate` function ကို existing codebase ထဲ import ထားပြီးသား (`lib/admin-formatters`) — reuse.

### Step E: View mode + URL builder

Component inside, after Step C:

```tsx
const viewMode = detectMode(start, end)

function navUrl(range: { start: string; end: string }): string {
  if (range.start === range.end) return `/admin/assignments?date=${range.start}`
  return `/admin/assignments?start=${range.start}&end=${range.end}`
}

function shiftRange(direction: 1 | -1): { start: string; end: string } {
  if (viewMode === 'day') {
    const d = offsetDate(start, direction)
    return { start: d, end: d }
  }
  if (viewMode === 'week') {
    const s = new Date(start + 'T00:00:00')
    const e = new Date(end + 'T00:00:00')
    s.setDate(s.getDate() + direction * 7)
    e.setDate(e.getDate() + direction * 7)
    return { start: s.toISOString().split('T')[0], end: e.toISOString().split('T')[0] }
  }
  const d = new Date(start + 'T00:00:00')
  d.setMonth(d.getMonth() + direction)
  return getMonthRange(d.toISOString().split('T')[0])
}
```

### Step F: Header date nav — REPLACE

Find the `{/* ── Header ── */}` section. Locate the `<div className="flex items-center gap-2">` that contains ← → arrows, date badge, calendar icon.

REMOVE the old navigation content inside that div.
REPLACE with:

**Preset buttons:**
```tsx
{/* Preset buttons */}
<div className="flex items-center gap-1 mr-2">
  {[
    { label: 'ဒီနေ့', getRange: () => ({ start: today, end: today }) },
    { label: 'ဒီအပတ်', getRange: () => getWeekRange(today) },
    { label: 'ဒီလ', getRange: () => getMonthRange(today) },
  ].map(preset => {
    const range = preset.getRange()
    const isActive = (preset.label === 'ဒီနေ့' && viewMode === 'day' && start === today)
      || (preset.label === 'ဒီအပတ်' && viewMode === 'week')
      || (preset.label === 'ဒီလ' && viewMode === 'month')
    return (
      <button
        key={preset.label}
        onClick={() => router.push(navUrl(range))}
        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
          isActive
            ? 'bg-zinc-900 text-white'
            : 'text-zinc-600 hover:bg-zinc-100 border border-zinc-200'
        }`}
      >
        {preset.label}
      </button>
    )
  })}
</div>
```

**← arrow** — replace existing prev button onClick:
```tsx
onClick={() => router.push(navUrl(shiftRange(-1)))}
```

**Date badge** — replace `{headerDateLine}` with:
```tsx
{viewMode === 'day'
  ? (datePrefixLabel(start, today) ? `${datePrefixLabel(start, today)} — ${formatDateLong(start)}` : formatDateLong(start))
  : viewMode === 'week'
    ? `ဒီအပတ် — ${new Date(start+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'})} – ${new Date(end+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`
    : `ဒီလ — ${new Date(start+'T00:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'})}`
}
```

**→ arrow** — replace existing next button onClick:
```tsx
onClick={() => router.push(navUrl(shiftRange(1)))}
```

**📅 picker + hidden input** — KEEP AS-IS (no change needed, existing works)

**REMOVE** old variables that are no longer needed:
```
const prevDate = offsetDate(date, -1)
const nextDate = offsetDate(date, 1)
const prefix = datePrefixLabel(date, today)
const dateEnglish = formatDateLong(date)
const headerDateLine = ...
```
⚠️ Before removing: grep these variable names in the FULL file. If used elsewhere → keep and adapt. If only used in header → safe to remove.

### Step G: Table — multi-day date headers

Find table body where bookings are mapped.

Add useMemo for date grouping:
```tsx
const bookingsByDate = useMemo(() => {
  if (isSingleDay) return null
  const grouped = new Map<string, typeof bookings>()
  for (const b of bookings) {
    const d = b.service_date
    if (!grouped.has(d)) grouped.set(d, [])
    grouped.get(d)!.push(b)
  }
  return new Map([...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)))
}, [bookings, isSingleDay])
```

In table body:
- `isSingleDay` = true → EXISTING render logic UNCHANGED (shift dividers, current behavior)
- `isSingleDay` = false → iterate `bookingsByDate`, show date header row before each day's bookings

Date header row:
```tsx
<tr>
  <td colSpan={/* match existing column count */} className="bg-zinc-50 px-4 py-2 text-xs font-semibold text-zinc-500 border-y border-zinc-100">
    {formatDateLong(dateKey)} · {dateBookings.length} booking{dateBookings.length > 1 ? 's' : ''}
  </td>
</tr>
```

⚠️ IMPORTANT: Reuse the EXISTING row render code for each booking.
- Read how rows are currently rendered (Step A investigate #3)
- Extract into helper function if needed
- Call same render for both single-day and multi-day paths
- DO NOT duplicate row render code

### Step H: Stats subtitle (optional — low priority)

IF time allows, update first stats card subtitle:
- Single day: existing text (unchanged)
- Multi-day: show date range

---

## VERIFY

1. `npm run build` — 0 errors
2. `/admin/assignments` (no params) = ဒီနေ့ single day = EXISTING BEHAVIOR 100%
3. `/admin/assignments?date=2026-03-29` = single day = works
4. "ဒီအပတ်" click → `?start=...&end=...` URL → week bookings → date headers
5. "ဒီလ" click → month bookings
6. ← → arrows: day=day shift, week=week shift, month=month shift
7. 📅 pick date → single day
8. Suggest/Accept/Override/⋯ menu = ALL still work
9. No console errors
10. Filter tabs (အားလုံး/မနက်/နေ့လည်) still work in single-day mode

## DO NOT
- DO NOT modify lib/auto-assign.ts
- DO NOT install npm packages
- DO NOT break single-day mode
- DO NOT duplicate booking row render code
