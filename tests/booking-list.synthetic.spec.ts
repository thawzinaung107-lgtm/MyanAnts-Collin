import { expect, test } from '@playwright/test'
import { dateFilterRange, isNeedsActionBooking, yangonDate, weekStart } from '@/app/admin/bookings/date-filters'

test('booking quick filters use Asia/Yangon calendar dates', () => {
  const now = new Date('2026-12-26T17:30:00.000Z')
  expect(yangonDate(now)).toBe('2026-12-27')
  expect(dateFilterRange('today', now)).toEqual({ start: '2026-12-27', end: '2026-12-27' })
  expect(dateFilterRange('tomorrow', now)).toEqual({ start: '2026-12-28', end: '2026-12-28' })
  expect(dateFilterRange('this_week', now)).toEqual({ start: '2026-12-21', end: '2026-12-27' })
  expect(weekStart('2027-01-03')).toBe('2026-12-28')
})

test('needs action is paid and unassigned only', () => {
  const base = {
    payment_status: 'confirmed',
    payment_confirmed_at: null,
    has_worker: false,
    status: 'pending_assignment',
  } as const
  expect(isNeedsActionBooking(base)).toBe(true)
  expect(isNeedsActionBooking({ ...base, has_worker: true })).toBe(false)
  expect(isNeedsActionBooking({ ...base, payment_status: 'pending_verification' })).toBe(false)
  expect(isNeedsActionBooking({ ...base, status: 'cancelled' })).toBe(false)
  expect(isNeedsActionBooking({ ...base, payment_status: null, payment_confirmed_at: '2026-12-26T00:00:00Z' })).toBe(true)
})
