import { expect, test } from '@playwright/test'
import { DEFAULT_FOLLOWUP_SETTINGS } from '../lib/followup-engine'
import { runFollowupCycle, type DormantRecord, type FollowupBooking, type FollowupLog, type FollowupRunnerDeps, type FollowupTask } from '../lib/followup-server'

const now = new Date('2026-12-10T03:30:00Z')
const customer = (id: string, telegram: string | null = null) => ({ id, name: `Customer ${id}`, phone: '123', telegram_chat_id: telegram, messenger_psid: 'psid', marketing_opt_out: false })
const booking = (id: string, telegram: string | null = null): FollowupBooking => ({ id, booking_number: 'MA-20261201-001', customer_id: id, service_date: '2026-12-01', shift: 'noon', status: 'completed', feedback_link_token: 'abc', customers: customer(id, telegram), services: { name: 'Cleaning', duration_hours: 3 } })
const dormant = (id: string, telegram: string | null = null): DormantRecord => ({ customer: customer(id, telegram), lastServiceDate: '2026-11-01', lastServiceName: 'Cleaning', hasActiveBooking: false, logs: [] })

function fixture() {
  const sends: string[] = []
  const tasks: FollowupTask[] = []
  const logs: FollowupLog[] = []
  const bookings = [booking('post', 'telegram-post')]
  const records = [dormant('old', 'telegram-old')]
  const deps: FollowupRunnerDeps = {
    getSettings: async () => ({ settings: { ...DEFAULT_FOLLOWUP_SETTINGS }, tableReady: true }),
    getPostServiceBookings: async () => bookings,
    getPostServiceHistory: async () => ({ sentBookingIds: [], requests: [] }),
    getDormantRecords: async () => records,
    countDormantToday: async () => 0,
    sendTelegram: async id => { sends.push(id) },
    sendMessenger: async id => { sends.push(id) },
    messengerAvailable: true,
    appUrl: 'https://example.test',
    createTask: async task => { tasks.push(task) },
    writeLog: async log => { logs.push(log) },
  }
  return { deps, sends, tasks, logs, bookings, records }
}

test('dry run reports candidates without delivery or writes', async () => {
  const f = fixture()
  const result = await runFollowupCycle({ dryRun: true, now, deps: f.deps })
  expect(result.postService.dueCount).toBe(1)
  expect(result.dormant.dueCount).toBe(1)
  expect(result.postService.items[0].status).toBe('planned')
  expect(f.sends).toEqual([])
  expect(f.tasks).toEqual([])
  expect(f.logs).toEqual([])
})

test('quiet hours and unavailable settings do no work', async () => {
  const f = fixture()
  f.deps.getPostServiceBookings = async () => { throw new Error('must not query') }
  const quiet = await runFollowupCycle({ now: new Date('2026-12-10T16:00:00Z'), deps: f.deps })
  expect(quiet.skippedQuietHours).toBe(true)
  expect(f.sends).toEqual([])
  f.deps.getSettings = async () => ({ settings: DEFAULT_FOLLOWUP_SETTINGS, tableReady: false })
  const unavailable = await runFollowupCycle({ now, deps: f.deps })
  expect(unavailable.tableReady).toBe(false)
  expect(f.logs).toEqual([])
})

test('sends and records Telegram messages', async () => {
  const f = fixture()
  const markups: unknown[] = []
  f.deps.sendTelegram = async (id, _message, markup) => { f.sends.push(id); markups.push(markup) }
  const result = await runFollowupCycle({ now, deps: f.deps })
  expect(f.sends).toEqual(['telegram-post', 'telegram-old'])
  expect(f.logs).toHaveLength(2)
  expect(f.logs.every(row => row.channel_used === 'telegram' && row.status === 'sent')).toBe(true)
  expect(f.logs[0].message_preview).toContain('https://example.test/r/abc')
  expect(result.dormant.items[0].status).toBe('sent')
  expect(markups[0]).toHaveProperty('inline_keyboard.0.0.callback_data', 'RATE:post:5')
  expect(markups[1]).toBeUndefined()
})

test('renders rich variables and legacy service name aliases in delivered follow-ups', async () => {
  const f = fixture()
  f.deps.getSettings = async () => ({ settings: { ...DEFAULT_FOLLOWUP_SETTINGS, post_service_template: '{{customer_name}} | {{service_type}} | {{service_name}} | {{service_date}} | {{booking_number}} | {{shift}} | {{review_url}}', dormant_template: '{{customer_name}} | {{last_service_type}} | {{last_service_name}} | {{last_service_date}} | {{days_since_last}}' }, tableReady: true })
  await runFollowupCycle({ now, deps: f.deps })
  expect(f.logs[0].message_preview).toBe('Customer post | Cleaning | Cleaning | 1 Dec 2026 | MA-20261201-001 | နေ့လယ်ပိုင်း | https://example.test/r/abc')
  expect(f.logs[1].message_preview).toBe('Customer old | Cleaning | Cleaning | 1 Nov 2026 | 39')
})

test('adds quick replies to a Messenger post-service follow-up', async () => {
  const f = fixture()
  f.bookings[0] = booking('post')
  f.records.length = 0
  f.deps.getPostServiceHistory = async () => ({ sentBookingIds: [], requests: [{ booking_id: 'post', reply_channel: 'messenger', reply_channel_user_id: 'psid', reply_window_expires_at: '2026-12-11T03:00:00Z' }] })
  let replies: Parameters<FollowupRunnerDeps['sendMessenger']>[2]
  f.deps.sendMessenger = async (_id, _message, buttons) => { replies = buttons }
  await runFollowupCycle({ now, deps: f.deps })
  expect(replies).toHaveLength(5)
  expect(replies?.[0]?.payload).toBe('RATE:post:5')
})

test('queues expired post-service and messenger-only dormant follow-ups', async () => {
  const f = fixture()
  f.bookings[0] = booking('post')
  f.records[0] = dormant('old')
  f.deps.getPostServiceHistory = async () => ({ sentBookingIds: [], requests: [{ booking_id: 'post', reply_channel: 'messenger', reply_channel_user_id: 'psid', reply_window_expires_at: '2026-12-10T03:00:00Z' }] })
  await runFollowupCycle({ now, deps: f.deps })
  expect(f.sends).toEqual([])
  expect(f.tasks.map(task => task.type)).toEqual(['post_service_followup', 'dormant_cold_followup'])
  expect(f.logs.map(row => [row.channel_used, row.status])).toEqual([['ops_task', 'queued_ops'], ['ops_task', 'queued_ops']])
})

test('enforces remaining daily capacity and reports deferred customers', async () => {
  const f = fixture()
  f.records.push(dormant('old2'), dormant('old3'))
  f.deps.getSettings = async () => ({ settings: { ...DEFAULT_FOLLOWUP_SETTINGS, dormant_daily_cap: 2 }, tableReady: true })
  f.deps.countDormantToday = async (start, end) => { expect([start, end]).toEqual(['2026-12-09T17:30:00.000Z', '2026-12-10T17:30:00.000Z']); return 1 }
  const result = await runFollowupCycle({ now, deps: f.deps })
  expect(result.dormant).toMatchObject({ sentToday: 1, dueCount: 3, cappedCount: 2 })
  expect(result.dormant.items).toHaveLength(1)
})

test('uses open Messenger window and queues on send failure', async () => {
  const f = fixture()
  f.bookings[0] = booking('post')
  f.records.length = 0
  f.deps.getPostServiceHistory = async () => ({ sentBookingIds: [], requests: [{ booking_id: 'post', reply_channel: 'messenger', reply_channel_user_id: 'psid', reply_window_expires_at: '2026-12-11T03:00:00Z' }] })
  f.deps.sendMessenger = async () => { throw new Error('network') }
  await runFollowupCycle({ now, deps: f.deps })
  expect(f.tasks[0].reason).toBe('Messenger send failed')
  expect(f.logs[0]).toMatchObject({ channel_used: 'ops_task', status: 'queued_ops' })
})

test('records failed sends and does not consume dormant capacity', async () => {
  const f = fixture()
  f.bookings.length = 0
  f.records.push(dormant('next'))
  f.deps.getSettings = async () => ({ settings: { ...DEFAULT_FOLLOWUP_SETTINGS, dormant_daily_cap: 1 }, tableReady: true })
  f.deps.sendTelegram = async () => { throw new Error('send failed') }
  const result = await runFollowupCycle({ now, deps: f.deps })
  expect(f.logs.map(row => row.status)).toEqual(['failed', 'queued_ops'])
  expect(result.dormant.cappedCount).toBe(0)
})
