# FIX 2 — Workers Page (V2)

Read CLAUDE.md first. If this task takes more than 15 minutes, run /compact.

Goal: "ကျွန်တော့်အဖွဲ့ ဘယ်လောက်အင်အားရှိ, ဘယ်သူ ယနေ့ အလုပ်ဖြစ်နေ"
Tool: Claude Code

Fix /admin/workers to show team capacity at a glance + full CRUD.

## PAGE PURPOSE
Manager checks: "ငါ့ team ဘယ်လောက်ရှိ, ဘယ်သူ ယနေ့ busy, ဘယ်သူ free"
Quick actions: Add worker, edit info, activate/deactivate.

## PRIORITY ORDER
A+B first (header + stats) → C+D next (filter + table) → E+F+G last (menu + cleanup + edge states)
If /compact triggers, A+B must be done.

## INVESTIGATE FIRST
1. Read AdminDashboard.tsx — stats cards, table, ⋯ menu, header style
2. Read BookingTable.tsx — ⋯ menu component for reuse
3. Read workers/page.tsx — current layout, filter, table, WHAT DATA is in props
4. Does workers page have today's booking data?
   ```bash
   grep -rn "bookings\|assignments" app/admin/workers/ --include="*.tsx"
   ```
5. Check shared ⋯ menu component:
   ```bash
   grep -rn "MoreVertical\|EllipsisVertical\|MenuDropdown\|RowMenu" app/admin/components/ --include="*.tsx"
   ```
6. Add Worker modal — exists already?
   ```bash
   grep -rn "AddWorker\|add.*worker\|addWorker\|CreateWorker\|WorkerForm\|WorkerModal" app/admin/ --include="*.tsx" | head -10
   ```
7. IF no shared ⋯ menu component found → create `app/admin/components/RowMenu.tsx`:
   - Simple reusable: accepts `items` array prop `{ label: string; onClick: () => void; className?: string; icon?: ReactNode }[]`
   - ⋯ trigger button (MoreVertical icon from lucide-react)
   - Dropdown: fixed position, same style as Assignments page ⋯ menu (bg-white rounded-xl shadow-xl border-zinc-200 py-1 w-52)
   - Click outside → close
   - Fix 3, Fix 4 will reuse this

## DATA RULE
Use ONLY data already in page props. If today booking data NOT available, use Active/Inactive for status column (no new server query).

## FIXES

### A) HEADER — match Dashboard pattern
- "Workers" title + "Worker စီမံခန့်ခွဲမှု" subtitle (same font/size as Dashboard)
- "+ Add Worker" button: same style as Dashboard "+ Booking အသစ်" (bg-zinc-900 text-white rounded-lg px-4 py-2 text-sm font-medium)
  - onClick: open existing add modal (found in investigate step 6)
  - IF no add modal exists → button opens a simple form modal (name, phone, township, branch, tier, gender)
- Same padding/spacing as Dashboard header

### B) STATS CARDS — page-specific data
```
[Total: 4] [Active: 3] [ယနေ့ Jobs: 2] [ယနေ့ Free: 1]
```
- Same card component/style as Dashboard stats cards
- "ယနေ့ Free" data: IF today booking data in props → calculate. IF NOT → show "Inactive: 1" instead
- Card icons: match Dashboard pattern (lucide-react icons, muted color)

### C) FILTER + SEARCH — single row, professional
Current: "Status: All Active Inactive" + "Tier: All Normal VIP" = 2 rows = cluttered

Fix: Single row, same style as Dashboard:
```
[🔍 Search name or phone...]  [All | Active | Inactive]  [All | Normal | VIP]  [3 workers]
```
- Search: same input style as Dashboard (same width, border, placeholder, Search icon)
- Status tabs: same pill style as Dashboard status tabs (bg-zinc-800 text-white active / bg-white border inactive)
- Tier tabs: same pill style, right after status
- Count badge: "3 workers" right-aligned, same as Dashboard "8 bookings"

### D) TABLE — match Dashboard style
- Same table header: uppercase text-xs font-semibold text-zinc-500 tracking-wide bg-zinc-50
- Same row padding (px-4 py-3), hover state (hover:bg-zinc-50)
- Columns:

| WORKER | PHONE | TOWNSHIP | BRANCH | TIER | STATUS | ⋯ |
|--------|-------|----------|--------|------|--------|---|

- **WORKER column:**
  - Initials avatar circle (w-8 h-8 rounded-full bg-zinc-200 text-xs font-medium — first letter of name)
  - Name: text-sm font-medium text-zinc-900
  - Gender subtitle: text-xs text-zinc-500 (e.g. "Female")
- **PHONE column:**
  - `<a href="tel:{phone}" className="text-blue-600 hover:underline">{phone}</a>`
  - Click = phone call (mobile) / copy (desktop)
- **TIER column:**
  - Badge: VIP = bg-purple-50 text-purple-700 border-purple-200 / Normal = bg-zinc-50 text-zinc-600 border-zinc-200
- **STATUS column:**
  - IF today booking data → "On Job (2)" = bg-blue-50 text-blue-700 / "Free" = bg-green-50 text-green-700
  - IF NOT → "Active" = green badge / "Inactive" = gray badge
  - (merge old "Work Status" + "Status" 2 columns → this 1 column)
- **⋯ column:** RowMenu component

### E) ⋯ MENU — full CRUD
- "Edit" → open existing edit modal
- "Deactivate" / "Activate" → toggle worker status (existing action)
- Same visual style as Assignments/Dashboard ⋯ menu
- DO NOT add "View detail" — Edit modal IS the detail view

### F) REMOVE/SIMPLIFY
- Remove "ယနေ့ အလုပ်ဝင်နိုင်သူ: 0/3" summary bar → replaced by stats cards
- Merge "Work Status" + "Status" 2 columns → single "STATUS" column
- "3 workers (filtered from 4)" → simplify to "3 workers" count badge

### G) EDGE STATES
- **Empty state (0 workers):** Show centered message "Worker မရှိသေးပါ" + "+ Add Worker" button (same style as header button). No empty table headers.
- **Loading:** IF existing loading/skeleton pattern found → use same. IF NOT → simple spinner or skeleton rows.
- **Search no results:** "ရှာဖွေမှု ရလဒ် မရှိပါ" message inside table area.

## VERIFY
- `npm run build` — 0 errors
- Stats cards match Dashboard style (same card component, same layout)
- Filter = single row, pill tabs, count badge
- Table matches Dashboard (header, row style, hover)
- Worker name has initials avatar circle
- Phone number = clickable tel: link (blue, underline on hover)
- ⋯ menu works (Edit, Deactivate/Activate)
- "STATUS" column = single meaningful column (not 2 separate columns)
- Search works (filter by name or phone)
- Empty state works (0 workers → message + add button)
- RowMenu component exists in app/admin/components/ (reusable)

## DO NOT
- Do NOT modify AdminDashboard.tsx or actions.ts
- Do NOT install npm packages
- Do NOT modify Assignments page
- Do NOT add view detail menu item (edit modal = detail view)
