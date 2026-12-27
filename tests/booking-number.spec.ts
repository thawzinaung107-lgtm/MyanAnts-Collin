import { test, expect } from '@playwright/test'

// Set harmless local values before loading the module; all database calls are mocked.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service'

import type { PendingPayload } from '../lib/booking-engine'

test.describe.configure({ mode: 'serial' })

let client: { rpc: unknown; from: unknown }
let originalRpc: unknown
let originalFrom: unknown
let generateBookingNumber: typeof import('../lib/booking-engine').generateBookingNumber
let createBooking: typeof import('../lib/booking-engine').createBooking

test.beforeAll(async () => {
  const { supabaseAdmin } = await import('../lib/supabase')
  ;({ generateBookingNumber, createBooking } = await import('../lib/booking-engine'))
  client = supabaseAdmin as unknown as { rpc: unknown; from: unknown }
  originalRpc = client.rpc
  originalFrom = client.from
})

test.afterEach(() => {
  client.rpc = originalRpc
  client.from = originalFrom
})

test('returns the atomic number from RPC', async () => {
  let args: unknown
  client.rpc = async (...input: unknown[]) => { args = input; return { data: 'MA-20261227-004', error: null } }
  expect(await generateBookingNumber('2026-12-27')).toBe('MA-20261227-004')
  expect(args).toEqual(['next_booking_number', { p_date: '2026-12-27' }])
})

for (const code of ['PGRST202', '42883', 'no rpc']) {
  test(`fallback uses highest sequence with gaps (${code})`, async () => {
    client.rpc = code === 'no rpc' ? undefined : async () => ({ data: null, error: { code, message: 'missing' } })
    client.from = () => ({ select: () => ({ like: () => ({ order: () => ({ range: async () => ({ data: [
      { booking_number: 'MA-20261227-001' }, { booking_number: 'MA-20261227-003' },
    ], error: null }) }) }) }) })
    expect(await generateBookingNumber('2026-12-27')).toBe('MA-20261227-004')
  })
}

test('retries booking number conflicts without repeating side effects', async () => {
  let sequence = 0
  let inserts = 0
  let updates = 0
  let addons = 0
  let events = 0
  const numbers: string[] = []
  client.rpc = async () => ({ data: `MA-20261227-00${++sequence}`, error: null })
  client.from = (table: string) => {
    if (table === 'bookings') return {
      insert: (row: { booking_number: string }) => ({ select: () => ({ single: async () => {
        numbers.push(row.booking_number)
        inserts++
        return inserts === 1
          ? { data: null, error: { code: '23505', message: 'duplicate key violates unique constraint "bookings_booking_number_key"' } }
          : { data: { id: 'booking-id', ...row }, error: null }
      } }) }),
      update: () => ({ eq: async () => { updates++; return { error: null } } }),
    }
    if (table === 'addons') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { name: 'Kit', price: 10 }, error: null }) }) }) }
    if (table === 'booking_addons') return { insert: async () => { addons++; return { error: null } } }
    if (table === 'request_events') return { insert: () => ({ select: () => ({ single: async () => { events++; return { data: { id: 'event' }, error: null } } }) }) }
    throw new Error(`Unexpected table ${table}`)
  }
  const payload: PendingPayload = {
    serviceId: 'service', serviceName: 'Cleaning', durationHours: 3, tier: 'standard',
    date: '2026-12-27', shift: 'morning', township: 'Yangon', teamSize: 1,
    basePrice: 50000, urgentFee: 0, holidayFee: 0, addonsTotal: 10, discount: 0,
    totalPrice: 50010, packageId: 'none', sessionLabel: 'none',
  }
  const booking = await createBooking('customer', 'yangon', payload, ['addon'])
  expect(booking.booking_number).toBe('MA-20261227-002')
  expect(booking.status).toBe('pending_assignment')
  expect(numbers).toEqual(['MA-20261227-001', 'MA-20261227-002'])
  expect({ inserts, updates, addons, events }).toEqual({ inserts: 2, updates: 1, addons: 1, events: 1 })
})
