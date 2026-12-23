// ── Shared date range helpers ────────────────────────────────────────────────
// Used by AssignmentsClient, DateRangeNav, and Dashboard.

export type ViewMode = 'day' | 'week' | 'month'

export function getWeekRange(refDate: string): { start: string; end: string } {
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

export function getMonthRange(refDate: string): { start: string; end: string } {
  const d = new Date(refDate + 'T00:00:00')
  const first = new Date(d.getFullYear(), d.getMonth(), 1)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return {
    start: first.toISOString().split('T')[0],
    end: last.toISOString().split('T')[0],
  }
}

export function detectMode(s: string, e: string): ViewMode {
  if (s === e) return 'day'
  const diff =
    (new Date(e + 'T00:00:00').getTime() - new Date(s + 'T00:00:00').getTime()) / 86400000
  if (diff <= 7) return 'week'
  return 'month'
}
