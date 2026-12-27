// ── Shared date range helpers ────────────────────────────────────────────────
// Used by AssignmentsClient, DateRangeNav, and Dashboard.

export type ViewMode = 'day' | 'week' | 'month'

const YANGON_TIME_ZONE = 'Asia/Yangon'
const MYANMAR_WEEKDAYS = ['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ']

function getYangonDateParts(date: Date): Record<string, string> {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: YANGON_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  )
}

/** Return the current calendar date in Asia/Yangon as YYYY-MM-DD. */
export function getYangonTodayIso(now = new Date()): string {
  const parts = getYangonDateParts(now)
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** Return an ISO date offset from the Asia/Yangon calendar date. */
export function getYangonDateOffsetIso(days: number, now = new Date()): string {
  const date = new Date(`${getYangonTodayIso(now)}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Return the Sunday=0..Saturday=6 weekday index for a calendar ISO date. */
export function getWeekdayIndexForIsoDate(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay()
}

/** Return the Myanmar weekday name for an instant in Asia/Yangon. */
export function getMyanmarWeekdayName(now = new Date()): string {
  return MYANMAR_WEEKDAYS[getWeekdayIndexForIsoDate(getYangonTodayIso(now))] ?? ''
}

/** Return the next Saturday in Asia/Yangon; Saturday itself has a delta of 0. */
export function getNextSaturdayIso(now = new Date()): string {
  const today = getYangonTodayIso(now)
  const delta = (6 - getWeekdayIndexForIsoDate(today) + 7) % 7
  return getYangonDateOffsetIso(delta, now)
}

/** Return the Monday of the week containing a calendar ISO date. */
export function getMondayIsoDate(isoDate: string): string {
  const day = getWeekdayIndexForIsoDate(isoDate)
  const daysToMonday = day === 0 ? -6 : 1 - day
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + daysToMonday)
  return date.toISOString().slice(0, 10)
}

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

/** Return the first day (inclusive) and first day of the following month in Yangon time. */
export function getYangonMonthBounds(
  period: 'this_month' | 'last_month',
  now = new Date(),
): { start: string; end: string } {
  const today = getYangonTodayIso(now)
  const [year, month] = today.split('-').map(Number)
  const monthOffset = period === 'this_month' ? 0 : -1
  const start = new Date(Date.UTC(year, month - 1 + monthOffset, 1))
  const end = new Date(Date.UTC(year, month + monthOffset, 1))
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  }
}

export function detectMode(s: string, e: string): ViewMode {
  if (s === e) return 'day'
  const diff =
    (new Date(e + 'T00:00:00').getTime() - new Date(s + 'T00:00:00').getTime()) / 86400000
  if (diff <= 7) return 'week'
  return 'month'
}
