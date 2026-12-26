export type BookingDateFilter = 'all' | 'today' | 'tomorrow' | 'this_week'

export function isNeedsActionBooking(row: {
  payment_status: string | null
  payment_confirmed_at: string | null
  has_worker: boolean
  status: string
}): boolean {
  return (
    (row.payment_status === 'confirmed' || row.payment_status === 'paid' || !!row.payment_confirmed_at) &&
    !row.has_worker &&
    !['cancelled', 'completed'].includes(row.status)
  )
}

export function yangonDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const value = (type: 'year' | 'month' | 'day') =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function addDays(date: string, amount: number): string {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + amount)
  return result.toISOString().slice(0, 10)
}

export function weekStart(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

export function dateFilterRange(
  filter: BookingDateFilter,
  now: Date = new Date(),
): { start: string; end: string } | null {
  const today = yangonDate(now)
  if (filter === 'today') return { start: today, end: today }
  if (filter === 'tomorrow') {
    const tomorrow = addDays(today, 1)
    return { start: tomorrow, end: tomorrow }
  }
  if (filter === 'this_week') {
    const start = weekStart(today)
    return { start, end: addDays(start, 6) }
  }
  return null
}
