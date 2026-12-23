# Dashboard Calendar — Extract + Implement

Read CLAUDE.md first. If this task takes more than 15 minutes, run /compact.

## GOAL
Dashboard (/admin) ထဲ Assignments page နဲ့ exact same date range navigation ထည့်:
- Preset buttons (ဒီနေ့ / ဒီအပတ် / ဒီလ)
- ← → mode-aware arrows
- Date badge showing selected range
- 📅 range picker dropdown (From/To)

## APPROACH
1. Assignments ထဲက date helpers + date nav UI ကို shared components အဖြစ် extract
2. Assignments ကို refactor (shared components import)
3. Dashboard page.tsx ကို date range server query support ထည့်
4. Dashboard UI ထဲ shared components implement

## PRIORITY ORDER
Step 1 (extract) → Step 2 (Assignments refactor + BUILD TEST) → Step 3 (Dashboard page.tsx) → Step 4 (Dashboard UI) → Step 5 (verify all)

---

## STEP 1: EXTRACT SHARED COMPONENTS

### 1A: Extract date helper functions → `lib/date-helpers.ts`

Read `app/admin/assignments/AssignmentsClient.tsx`. Find these functions (defined outside or inside the component):
- `getWeekRange(refDate: string)`
- `getMonthRange(refDate: string)`
- `detectMode(s: string, e: string)`

Plus any related types (e.g. `ViewMode`).

Create `lib/date-helpers.ts`:
- Move these pure functions there
- Export all of them
- Keep the same logic, no changes

### 1B: Extract DateRangeNav UI → `app/admin/components/DateRangeNav.tsx`

From AssignmentsClient.tsx, extract the entire date navigation header area into a reusable component:

```tsx
interface DateRangeNavProps {
  start: string          // current range start (ISO date)
  end: string            // current range end (ISO date)
  today: string          // today's date (ISO date)
  basePath: string       // e.g. '/admin/assignments' or '/admin'
}
```

This component should contain:
- Preset buttons (ဒီနေ့ / ဒီအပတ် / ဒီလ)
- ← → arrows with mode-aware shifting
- Date badge showing range
- 📅 range picker dropdown (From/To)
- All the state: showRangePicker, rangeFrom, rangeTo
- URL navigation using basePath:
  - Single day today: `router.push(basePath)` (no params)
  - Single day other: `router.push(basePath + '?date=' + date)`
  - Range: `router.push(basePath + '?start=' + start + '&end=' + end)`
- Import helpers from `lib/date-helpers`
- Import `offsetDate`, `datePrefixLabel`, `formatDateLong` from `lib/admin-formatters`
- navUrl and shiftRange logic lives INSIDE this component

---

## STEP 2: REFACTOR ASSIGNMENTS

In `app/admin/assignments/AssignmentsClient.tsx`:

1. Remove the extracted functions (now in lib/date-helpers.ts)
2. Remove the extracted date nav JSX + states (showRangePicker, rangeFrom, rangeTo)
3. Import and use:
   ```tsx
   import { getWeekRange, getMonthRange, detectMode } from '@/lib/date-helpers'
   import DateRangeNav from '@/app/admin/components/DateRangeNav'
   ```
4. In the header, replace old date nav with:
   ```tsx
   <DateRangeNav start={start} end={end} today={today} basePath="/admin/assignments" />
   ```
5. Keep `const date = start` and `const isSingleDay = start === end` (used by table/stats)

**BUILD TEST: `npm run build` — 0 errors BEFORE proceeding.**
**Manual verify: localhost /admin/assignments — presets, arrows, badge, picker all work.**

⚠️ STOP here if build fails. Fix until 0 errors. Do NOT touch Dashboard until Assignments works.

---

## STEP 3: DASHBOARD page.tsx — Date Range Support

File: `app/admin/page.tsx`

### Change 1: Accept searchParams

FIND:
```tsx
export default async function AdminPage() {
```
REPLACE:
```tsx
export default async function AdminPage({
  searchParams,
}: {
  searchParams: { date?: string; start?: string; end?: string }
}) {
```

### Change 2: Dynamic date range

FIND:
```tsx
  const today = new Date().toISOString().split('T')[0]

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
```
REPLACE:
```tsx
  const today = new Date().toISOString().split('T')[0]
  const start = searchParams.start ?? searchParams.date ?? today
  const end = searchParams.end ?? searchParams.date ?? today

  // Fetch range: at minimum 7 days back (for recent bookings table), extended if range is wider
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  const fetchStart = start < sevenDaysAgo ? start : sevenDaysAgo
  const fetchEnd = end > today ? end : today
```

### Change 3: Supabase query

FIND:
```tsx
      .gte('service_date', sevenDaysAgo)
```
REPLACE:
```tsx
      .gte('service_date', fetchStart)
      .lte('service_date', fetchEnd)
```

### Change 4: Stats — range-aware

FIND:
```tsx
  const todayRows = rows.filter((b) => b.service_date === today)

  const stats: DashboardStats = {
    totalToday: todayRows.length,
    pendingAssignment: rows.filter((b) => b.status === 'pending_assignment').length,
    assigned: rows.filter((b) => b.status === 'assigned').length,
    inProgress: rows.filter((b) => b.status === 'in_progress').length,
    completedToday: todayRows.filter((b) => b.status === 'completed').length,
    todayRevenue: todayRows
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.total_price ?? 0), 0),
  }
```
REPLACE:
```tsx
  const rangeRows = rows.filter((b) => b.service_date >= start && b.service_date <= end)

  const stats: DashboardStats = {
    totalToday: rangeRows.length,
    pendingAssignment: rangeRows.filter((b) => b.status === 'pending_assignment').length,
    assigned: rangeRows.filter((b) => b.status === 'assigned').length,
    inProgress: rangeRows.filter((b) => b.status === 'in_progress').length,
    completedToday: rangeRows.filter((b) => b.status === 'completed').length,
    todayRevenue: rangeRows
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.total_price ?? 0), 0),
  }
```

### Change 5: Pass date range to client

FIND:
```tsx
      <DashboardClient bookings={rows} stats={stats} />
```
REPLACE:
```tsx
      <DashboardClient bookings={rows} stats={stats} start={start} end={end} today={today} />
```

---

## STEP 4: DASHBOARD CLIENT UI

### 4A: DashboardClient.tsx

Add start, end, today to Props interface. Pass them through to AdminDashboard.

### 4B: AdminDashboard.tsx

Add start, end, today to Props. Import and add DateRangeNav in the header:

```tsx
import DateRangeNav from './DateRangeNav'

// In the Page Header section, right side:
<DateRangeNav start={start} end={end} today={today} basePath="/admin" />
```

Layout: Title left, DateRangeNav right — same pattern as Assignments header.

### 4C: StatsCards label — range-aware (IMPORTANT)

Investigate StatsCards:
```bash
grep -n "ဒီနေ့\|Total\|totalToday\|label" app/admin/components/StatsCards.tsx | head -15
cat app/admin/components/StatsCards.tsx
```

Problem: Stats card labels say "ဒီနေ့ Jobs" etc. When user selects "ဒီအပတ်", showing "ဒီနေ့ Jobs: 15" is MISLEADING.

Fix: Pass `start`, `end`, `today` (or a computed `rangeLabel` string) to StatsCards.
- If isSingleDay AND start === today → label = "ဒီနေ့" (existing)
- If isSingleDay AND start !== today → label = formatted date (e.g. "28 Mar")
- If range → label = "22 Mar – 28 Mar" (short range format)

Update the label in StatsCards wherever "ဒီနေ့" is hardcoded → use dynamic label.
E.g. "ဒီနေ့ Jobs" → `${rangeLabel} Jobs`

### 4D: Existing date filter compatibility

Investigate:
```bash
grep -n "filters.date\|date.*filter\|setFilters.*date" app/admin/components/AdminDashboard.tsx
```

AdminDashboard has `filters.date` (line 42) that filters bookings client-side.
When DateRangeNav controls date range via URL:
- Server already fetches range-filtered data
- `filters.date` becomes redundant for range navigation

Handle:
- IF filters.date is shown as a date input/dropdown in UI → KEEP it (user can further filter within range)
- IF filters.date is ONLY used as the primary date navigation → REMOVE it (replaced by DateRangeNav)
- Check by reading AdminDashboard JSX: is there a visible date filter control?

---

## STEP 5: VERIFY ALL

1. `npm run build` — 0 errors
2. `/admin` (no params) = ဒီနေ့ active, today stats
3. Dashboard ဒီအပတ် click → stats update for week range
4. Dashboard ဒီလ click → month stats
5. Dashboard ← → arrows shift range
6. Dashboard 📅 picker → custom range → stats update
7. Dashboard date badge shows selected range ("22 Mar – 28 Mar 2026")
8. `/admin/assignments` = STILL WORKS (no regression)
9. Assignments presets, arrows, badge, picker all work
10. Stats card labels update based on range (NOT hardcoded "ဒီနေ့" for week/month)
11. No console errors

## DO NOT
- Do NOT install npm packages
- Do NOT change DashboardStats interface field names
- Do NOT break Assignments page
- Do NOT skip Step 2 build test
- Do NOT proceed to Step 3 if Step 2 fails
