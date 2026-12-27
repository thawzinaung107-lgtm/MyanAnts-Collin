import { expect } from '@playwright/test'
import { test } from '@/tests/helpers/server-action-context'
import { mock } from 'node:test'
import { getBookingsOverview } from '@/app/admin/bookings/actions'
import { dateFilterRange, isNeedsActionBooking, yangonDate, weekStart } from '@/app/admin/bookings/date-filters'

test.afterEach(() => mock.restoreAll())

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

test('bookings overview derives stats and status counts from one read', async () => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: Request | URL | string) => {
    const url = input instanceof Request ? input.url : String(input)
    requests.push(url)
    return Response.json([
      { status: 'completed', payment_status: 'paid', total_price: 50000, service_date: '2000-12-26' },
      { status: 'pending_assignment', payment_status: 'confirmed', total_price: 75000, service_date: '2000-12-27' },
      { status: 'cancelled', payment_status: 'pending', total_price: 30000, service_date: '2026-11-01' },
    ])
  })

  const overview = await getBookingsOverview()

  expect(requests).toHaveLength(1)
  expect(overview.stats.total).toBe(3)
  expect(overview.stats.revenueMonth).toBe(0)
  expect(overview.statusCounts.all).toBe(3)
  expect(overview.statusCounts.pending).toBe(1)
})
