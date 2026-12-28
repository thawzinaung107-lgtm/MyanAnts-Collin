import { expect, test } from '@playwright/test'
import { buildMessengerStarQuickReplies, buildQuickRatePayload, buildTelegramStarKeyboard, parseQuickRatePayload, recordQuickFeedback, type QuickRateDeps } from '../lib/feedback-quick-rate'

function fixture() {
  const rows: Parameters<QuickRateDeps['insertFeedback']>[0][] = []
  const tasks: Parameters<QuickRateDeps['createTask']>[0][] = []
  const recalculated: string[] = []
  let received: string | null = null
  const deps: QuickRateDeps = {
    getBooking: async () => ({ id: 'b', booking_number: '123', customer_id: 'c', feedback_received_at: received, customers: { id: 'c', name: 'Customer', phone: '09', telegram_chat_id: '42', messenger_psid: 'psid' }, assignments: [{ worker_id: 'worker', is_lead: true }] }),
    hasFeedback: async () => rows.length > 0,
    insertFeedback: async row => { rows.push(row); return 'inserted' },
    markReceived: async (_id, at) => { received = at },
    recalculate: async id => { recalculated.push(id) },
    createTask: async task => { tasks.push(task) },
  }
  return { deps, rows, tasks, recalculated, received: () => received }
}

test('parses only valid quick rating payloads', () => {
  expect(parseQuickRatePayload(buildQuickRatePayload('booking-1', 5))).toEqual({ bookingId: 'booking-1', rating: 5 })
  for (const payload of ['', 'RATE::1', 'RATE: :1', 'RATE:b:0', 'RATE:b:6', 'RATE:b:1.0', 'RATE:b:01', 'RATE:b:1:2', 'rate:b:1', 'RATE:b:1\n']) expect(parseQuickRatePayload(payload)).toBeNull()
})

test('builds channel buttons within Messenger title limits', () => {
  const replies = buildMessengerStarQuickReplies('b')
  expect(replies).toHaveLength(5)
  expect(replies.every(r => r.title.length <= 20 && r.payload.startsWith('RATE:'))).toBe(true)
  const buttons = buildTelegramStarKeyboard('b').inline_keyboard.flat()
  expect(buttons.map(b => b.text)).toEqual(['⭐ 5', '⭐ 4', '⭐ 3', '⭐ 2', '⭐ 1'])
  expect(buttons.every(b => b.callback_data.startsWith('RATE:'))).toBe(true)
})

test('records five stars and recalculates worker KPI', async () => {
  const f = fixture()
  expect(await recordQuickFeedback({ bookingId: 'b', rating: 5, channel: 'telegram', senderId: 42, deps: f.deps })).toMatchObject({ ok: true, alreadyRated: false, lowRating: false })
  expect(f.rows).toMatchObject([{ booking_id: 'b', worker_id: 'worker', rating: 5, source: 'telegram' }])
  expect(f.received()).toBeTruthy()
  expect(f.recalculated).toEqual(['worker'])
  expect(f.tasks).toEqual([])
})

test('records low ratings and creates follow-up task', async () => {
  const f = fixture()
  await recordQuickFeedback({ bookingId: 'b', rating: 2, channel: 'messenger', senderId: 'psid', deps: f.deps })
  expect(f.rows).toHaveLength(1)
  expect(f.tasks).toMatchObject([{ type: 'low_rating_followup', booking_id: 'b', customer_id: 'c', reason: 'Low quick-rate feedback (2★)' }])
})

test('duplicate taps do not insert again', async () => {
  const f = fixture()
  const input = { bookingId: 'b', rating: 5 as const, channel: 'telegram' as const, senderId: '42', deps: f.deps }
  await recordQuickFeedback(input)
  expect(await recordQuickFeedback(input)).toMatchObject({ ok: true, alreadyRated: true })
  expect(f.rows).toHaveLength(1)
})

test('rejects a different sender', async () => {
  const f = fixture()
  expect(await recordQuickFeedback({ bookingId: 'b', rating: 5, channel: 'messenger', senderId: 'wrong', deps: f.deps })).toEqual({ ok: false, reason: 'not_found_or_mismatch' })
  expect(f.rows).toHaveLength(0)
})

test('records without an assigned worker', async () => {
  const f = fixture()
  const getBooking = f.deps.getBooking
  f.deps.getBooking = async id => { const booking = await getBooking(id); return booking ? { ...booking, assignments: [] } : null }
  const result = await recordQuickFeedback({ bookingId: 'b', rating: 5, channel: 'telegram', senderId: '42', deps: f.deps })
  expect(result).toMatchObject({ ok: true, alreadyRated: false })
  expect(f.rows[0].worker_id).toBeNull()
  expect(f.recalculated).toEqual([])
})

test('treats a concurrent unique constraint conflict as a duplicate', async () => {
  const f = fixture()
  f.deps.insertFeedback = async () => 'duplicate'
  expect(await recordQuickFeedback({ bookingId: 'b', rating: 2, channel: 'telegram', senderId: '42', deps: f.deps })).toMatchObject({ ok: true, alreadyRated: true })
  expect(f.tasks).toEqual([])
})
