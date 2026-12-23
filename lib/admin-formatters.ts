// Shared formatting utilities for admin UI components.

/** Date-only YYYY-MM-DD (bookings.service_date, package expiry_date, etc.) */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

function parseAdminDate(value: string): Date | null {
  const s = value?.trim()
  if (!s) return null
  const d = DATE_ONLY.test(s) ? new Date(s + 'T00:00:00') : new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Short format: "5 Apr 2026" — used in tables. Supports YYYY-MM-DD or full ISO (e.g. timestamptz). */
export function formatDate(iso: string): string {
  const d = parseAdminDate(iso)
  if (!d) return '—'
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

/** Long format: "Sunday, 5 April 2026" — used in detail views */
export function formatDateLong(iso: string): string {
  const d = parseAdminDate(iso)
  if (!d) return '—'
  return d.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

export function formatMMK(n: number): string {
  return new Intl.NumberFormat('en-US').format(n) + ' ကျပ်'
}

export function shiftToSlot(shift: string, durationHours?: number): string {
  if (durationHours && durationHours >= 8) return '9:00 AM – 5:00 PM'
  if (shift === 'morning') return '9:00 AM – 12:00 PM'
  if (shift === 'noon') return '2:00 PM – 5:00 PM'
  return shift
}

/** Full shift label with Myanmar name — used in detail views */
export function shiftToLabel(shift: string): string {
  if (shift === 'morning') return '9:00 AM – 12:00 PM (မနက်ဆိုင်း)'
  if (shift === 'noon') return '2:00 PM – 5:00 PM (နေ့လည်ဆိုင်း)'
  return shift
}

/** Display-safe tier label — 'standard' DB value → "Normal", 'vip' → "VIP" */
export function tierLabel(dbTier: string): string {
  return dbTier === 'vip' ? 'VIP' : 'Standard'
}

/** Offset a YYYY-MM-DD date string by `days` (positive = forward, negative = backward). */
export function offsetDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

export function formatDayLabel(dateStr: string, today: string, tmrw: string): string {
  if (dateStr === today) return 'ဒီနေ့'
  if (dateStr === tmrw) return 'မနက်ဖြန်'
  const d = parseAdminDate(dateStr)
  if (!d) return dateStr
  return d.toLocaleDateString('en-US', {
    weekday: 'short', day: 'numeric', month: 'short',
  })
}
