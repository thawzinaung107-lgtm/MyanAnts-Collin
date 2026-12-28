// Server-only: database access and outbound messaging are kept out of the pure engine.
import {
  DEFAULT_FOLLOWUP_SETTINGS, evaluateDormantCustomer, evaluatePostServiceFollowup,
  formatFollowupDate, formatFollowupShiftMm, isWithinQuietHours, renderFollowupTemplate, validateFollowupSettings,
  type FollowupChannel, type FollowupSettings, type FollowupStatus, type FollowupType,
} from '@/lib/followup-engine'
import { buildMessengerStarQuickReplies, buildTelegramStarKeyboard } from '@/lib/feedback-quick-rate'
import type { TelegramInlineKeyboardMarkup } from '@/lib/telegram'
import type { QuickReply } from '@/lib/messenger'

type Customer = { id: string; name: string | null; phone: string | null; telegram_chat_id: string | null; messenger_psid: string | null; marketing_opt_out: boolean }
type Service = { name: string | null; duration_hours: number | null }
export type FollowupBooking = { id: string; booking_number: string | null; customer_id: string; service_date: string; shift: string; status: string; feedback_link_token: string | null; customers: Customer | null; services: Service | null }
export type FollowupRequest = { booking_id: string; reply_channel: string | null; reply_channel_user_id: string | null; reply_window_expires_at: string | null }
export type FollowupLog = { customer_id: string; booking_id: string | null; followup_type: FollowupType; channel_used: FollowupChannel; status: FollowupStatus; attempt_number: number; message_preview: string; error_message: string | null; sent_at: string }
export type FollowupTask = { type: string; booking_id: string | null; customer_id: string; customer_phone: string | null; content: string; reason: string; status: 'pending' }
export type DormantRecord = { customer: Customer; lastServiceDate: string; lastServiceName: string; hasActiveBooking: boolean; logs: { followupType: FollowupType; status: FollowupStatus; sentAt: string }[] }

export type FollowupRunnerDeps = {
  getSettings: () => Promise<{ settings: FollowupSettings; tableReady: boolean }>
  getPostServiceBookings: (from: string, today: string) => Promise<FollowupBooking[]>
  getPostServiceHistory: (ids: string[]) => Promise<{ sentBookingIds: string[]; requests: FollowupRequest[] }>
  getDormantRecords: (today: string) => Promise<DormantRecord[]>
  countDormantToday: (start: string, end: string) => Promise<number>
  sendTelegram: (recipient: string, message: string, markup?: TelegramInlineKeyboardMarkup) => Promise<void>
  sendMessenger: (recipient: string, message: string, quickReplies?: QuickReply[]) => Promise<void>
  messengerAvailable: boolean
  appUrl: string
  createTask: (task: FollowupTask) => Promise<void>
  writeLog: (log: FollowupLog) => Promise<void>
}
type ResultItem = { customerId: string; bookingId: string | null; channel: FollowupChannel; status: 'planned' | 'sent' | 'queued_ops' | 'failed'; error?: string }
export type FollowupRunResult = { dryRun: boolean; skippedQuietHours: boolean; tableReady: boolean; ranAt: string; postService: { dueCount: number; items: ResultItem[] }; dormant: { dueCount: number; sentToday: number; cappedCount: number; items: ResultItem[] } }

const missingTable = (error: { code?: string } | null) => error?.code === '42P01' || error?.code === 'PGRST205'
const db = async () => (await import('@/lib/supabase')).supabaseAdmin
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

export async function getFollowupSettings(): Promise<{ settings: FollowupSettings; tableReady: boolean }> {
  const { data, error } = await (await db()).from('followup_settings').select('*').eq('id', 'default').maybeSingle()
  if (missingTable(error) || (!error && !data)) return { settings: { ...DEFAULT_FOLLOWUP_SETTINGS }, tableReady: false }
  fail(error)
  const checked = validateFollowupSettings(data as FollowupSettings)
  if (!checked.valid || !checked.normalized) throw new Error(`Invalid stored follow-up settings: ${checked.errors.join(', ')}`)
  return { settings: checked.normalized, tableReady: true }
}

export async function updateFollowupSettings(input: Partial<FollowupSettings>): Promise<FollowupSettings> {
  // Merge with current settings so a partial update does not reset unrelated fields.
  const current = await getFollowupSettings()
  const checked = validateFollowupSettings({ ...current.settings, ...input })
  if (!checked.valid || !checked.normalized) throw new Error(`Invalid follow-up settings: ${checked.errors.join(', ')}`)
  const { data, error } = await (await db()).from('followup_settings').upsert({ ...checked.normalized, updated_at: new Date().toISOString() }).select('*').single()
  fail(error)
  return data as FollowupSettings
}

export async function getRecentFollowupLogs(limit = 50) {
  const { data, error } = await (await db()).from('followup_logs').select('*, customers(name, phone), bookings(booking_number)').order('sent_at', { ascending: false }).limit(limit)
  if (missingTable(error)) return []
  fail(error)
  return data ?? []
}

// Fetch every page; PostgREST commonly caps individual responses at 1,000 rows.
async function pages<T>(fetchPage: (start: number, end: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const result: T[] = []
  for (let start = 0; ; start += 1000) {
    const { data, error } = await fetchPage(start, start + 999)
    fail(error)
    const rows = (data ?? []) as T[]
    result.push(...rows)
    if (rows.length < 1000) return result
  }
}

async function defaultDeps(): Promise<FollowupRunnerDeps> {
  const client = await db()
  const { sendMessage } = await import('@/lib/telegram')
  const pageToken = (process.env.MESSENGER_PAGE_ACCESS_TOKEN ?? process.env.PAGE_ACCESS_TOKEN)?.trim()
  return {
    getSettings: getFollowupSettings,
    async getPostServiceBookings(from, today) {
      return pages<FollowupBooking>((start, end) => client.from('bookings').select('id,booking_number,customer_id,service_date,shift,status,feedback_link_token,customers(id,name,phone,telegram_chat_id,messenger_psid,marketing_opt_out),services(name,duration_hours)').gte('service_date', from).lte('service_date', today).in('status', ['confirmed', 'assigned', 'in_progress', 'completed']).order('id').range(start, end))
    },
    async getPostServiceHistory(ids) {
      const sentBookingIds: string[] = []
      const requests: FollowupRequest[] = []
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100)
        const logs = await pages<{ booking_id: string }>((start, end) => client.from('followup_logs').select('booking_id').in('booking_id', batch).eq('followup_type', 'post_service').in('status', ['sent', 'queued_ops']).order('id').range(start, end))
        sentBookingIds.push(...logs.map(row => row?.booking_id))
        requests.push(...await pages<FollowupRequest>((start, end) => client.from('service_requests').select('booking_id,reply_channel,reply_channel_user_id,reply_window_expires_at').in('booking_id', batch).order('id').range(start, end)))
      }
      return { sentBookingIds, requests }
    },
    async countDormantToday(start, end) {
      const { count, error } = await client.from('followup_logs').select('id', { count: 'exact', head: true }).eq('followup_type', 'dormant').in('status', ['sent', 'queued_ops']).gte('sent_at', start).lt('sent_at', end)
      fail(error)
      return count ?? 0
    },
    async getDormantRecords(today) {
      type Row = { customer_id: string | null; service_date: string; status: string; customers: Customer | null; services: Service | null }
      const bookings = await pages<Row>((start, end) => client.from('bookings').select('customer_id,service_date,status,customers!inner(id,name,phone,telegram_chat_id,messenger_psid,marketing_opt_out),services(name,duration_hours)').eq('customers.marketing_opt_out', false).in('status', ['pending', 'pending_assignment', 'confirmed', 'assigned', 'in_progress', 'completed']).order('id').range(start, end))
      const records = new Map<string, DormantRecord>()
      const active = new Set<string>()
      for (const row of bookings) {
        const customer = row?.customers
        if (!customer?.id || !row?.service_date) continue
        if (row?.service_date >= today && ['pending', 'pending_assignment', 'confirmed', 'assigned', 'in_progress'].includes(row?.status)) active.add(customer.id)
        if (row?.service_date >= today || !['completed', 'confirmed', 'assigned'].includes(row?.status)) continue
        const previous = records.get(customer.id)
        if (!previous || row.service_date > previous.lastServiceDate) records.set(customer.id, { customer, lastServiceDate: row.service_date, lastServiceName: row?.services?.name ?? '', hasActiveBooking: false, logs: [] })
      }
      const ids = Array.from(records.keys())
      active.forEach(id => { const record = records.get(id); if (record) record.hasActiveBooking = true })
      for (let i = 0; i < ids.length; i += 100) {
        const logs = await pages<{ customer_id: string; followup_type: FollowupType; status: FollowupStatus; sent_at: string }>((start, end) => client.from('followup_logs').select('customer_id,followup_type,status,sent_at').in('customer_id', ids.slice(i, i + 100)).eq('followup_type', 'dormant').in('status', ['sent', 'queued_ops']).order('id').range(start, end))
        for (const log of logs) records.get(log?.customer_id)?.logs.push({ followupType: log?.followup_type, status: log?.status, sentAt: log?.sent_at })
      }
      return Array.from(records.values())
    },
    sendTelegram: sendMessage,
    async sendMessenger(recipient, message, quickReplies) {
      const response = await fetch('https://graph.facebook.com/v19.0/me/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pageToken}` }, body: JSON.stringify({ messaging_type: 'RESPONSE', recipient: { id: recipient }, message: { text: message, ...(quickReplies ? { quick_replies: quickReplies } : {}) } }) })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body || body?.error) throw new Error('Messenger send failed')
    },
    messengerAvailable: Boolean(pageToken),
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'https://agent.myanants.com',
    async createTask(task) { const { error } = await client.from('ops_tasks').insert(task); fail(error) },
    async writeLog(log) { const { error } = await client.from('followup_logs').insert(log); fail(error) },
  }
}

const dayMs = 86400000
const offset = 390 * 60000
export async function runFollowupCycle(options: { dryRun?: boolean; now?: Date; deps?: FollowupRunnerDeps } = {}): Promise<FollowupRunResult> {
  const now = options.now ?? new Date()
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid run time')
  const dryRun = options.dryRun ?? false
  const deps = options.deps ?? await defaultDeps()
  const { settings, tableReady } = await deps.getSettings()
  const result: FollowupRunResult = { dryRun, skippedQuietHours: false, tableReady, ranAt: now.toISOString(), postService: { dueCount: 0, items: [] }, dormant: { dueCount: 0, sentToday: 0, cappedCount: 0, items: [] } }
  // Never send when logs/settings are unavailable: deduplication would be impossible.
  if (!tableReady) return result
  if (isWithinQuietHours(now, settings.quiet_hours_start, settings.quiet_hours_end)) { result.skippedQuietHours = true; return result }
  const dayStart = Math.floor((now.getTime() + offset) / dayMs) * dayMs
  const today = new Date(dayStart).toISOString().slice(0, 10)
  const from = new Date(dayStart - 14 * dayMs).toISOString().slice(0, 10)

  async function dispatch(customer: Customer, bookingId: string | null, type: FollowupType, message: string, attempt: number, messengerId: string | null, reason: string): Promise<ResultItem> {
    let channel: FollowupChannel = customer?.telegram_chat_id ? 'telegram' : messengerId && deps.messengerAvailable ? 'messenger' : 'ops_task'
    let status: ResultItem['status'] = 'planned'
    let errorMessage: string | undefined
    if (!dryRun) {
      try {
        if (channel === 'telegram') await deps.sendTelegram(customer.telegram_chat_id!, message, type === 'post_service' && bookingId ? buildTelegramStarKeyboard(bookingId) : undefined)
        if (channel === 'messenger') {
          try { await deps.sendMessenger(messengerId!, message, type === 'post_service' && bookingId ? buildMessengerStarQuickReplies(bookingId) : undefined) } catch { channel = 'ops_task'; reason = 'Messenger send failed' }
        }
        if (channel === 'ops_task') await deps.createTask({ type: type === 'post_service' ? 'post_service_followup' : 'dormant_cold_followup', booking_id: bookingId, customer_id: customer.id, customer_phone: customer?.phone ?? null, content: message, reason, status: 'pending' })
        status = channel === 'ops_task' ? 'queued_ops' : 'sent'
      } catch (error) { status = 'failed'; errorMessage = error instanceof Error ? error.message : 'Follow-up delivery failed' }
      await deps.writeLog({ customer_id: customer.id, booking_id: bookingId, followup_type: type, channel_used: channel, status, attempt_number: attempt, message_preview: message, error_message: errorMessage ?? null, sent_at: now.toISOString() })
    }
    return { customerId: customer.id, bookingId, channel, status, ...(errorMessage ? { error: errorMessage } : {}) }
  }

  if (settings.post_service_enabled) {
    const bookings = await deps.getPostServiceBookings(from, today)
    const history = await deps.getPostServiceHistory(bookings.map(booking => booking.id))
    const sent = new Set(history.sentBookingIds)
    for (const booking of bookings) {
      const customer = booking?.customers
      if (!customer?.id) continue
      const decision = evaluatePostServiceFollowup({ serviceDate: booking?.service_date, shift: booking?.shift === 'noon' ? 'afternoon' : booking?.shift, durationHours: booking?.services?.duration_hours, status: booking?.status, alreadySent: sent.has(booking?.id), marketingOptOut: customer?.marketing_opt_out }, settings, now)
      if (!decision.due) continue
      result.postService.dueCount++
      const request = history.requests.find(row => row?.booking_id === booking.id && row?.reply_channel === 'messenger' && row?.reply_channel_user_id && row?.reply_window_expires_at && Date.parse(row.reply_window_expires_at) > now.getTime())
      const reviewUrl = booking?.feedback_link_token ? `${deps.appUrl.replace(/\/$/, '')}/r/${encodeURIComponent(booking.feedback_link_token)}` : ''
      const message = renderFollowupTemplate(settings.post_service_template, { customer_name: customer?.name, service_type: booking?.services?.name, service_name: booking?.services?.name, service_date: formatFollowupDate(booking?.service_date), booking_number: booking?.booking_number, shift: formatFollowupShiftMm(booking?.shift), review_url: reviewUrl })
      result.postService.items.push(await dispatch(customer, booking.id, 'post_service', message, 1, request?.reply_channel_user_id ?? null, 'Messenger reply window unavailable'))
    }
  }
  if (settings.dormant_enabled) {
    const sentToday = await deps.countDormantToday(new Date(dayStart - offset).toISOString(), new Date(dayStart + dayMs - offset).toISOString())
    result.dormant.sentToday = sentToday
    let remaining = Math.max(0, settings.dormant_daily_cap - sentToday)
    for (const record of await deps.getDormantRecords(today)) {
      const decision = evaluateDormantCustomer({ lastServiceDate: record.lastServiceDate, marketingOptOut: record.customer?.marketing_opt_out, hasActiveBooking: record.hasActiveBooking, logs: record.logs }, settings, now)
      if (!decision.due) continue
      result.dormant.dueCount++
      if (remaining <= 0) { result.dormant.cappedCount++; continue }
      const message = renderFollowupTemplate(settings.dormant_template, { customer_name: record.customer?.name, days_since_last: decision.daysSinceLast, last_service_type: record.lastServiceName, last_service_name: record.lastServiceName, last_service_date: formatFollowupDate(record.lastServiceDate) })
      const item = await dispatch(record.customer, null, 'dormant', message, decision.nextAttemptNumber, null, `Dormant ${decision.daysSinceLast}d — cold follow-up`)
      result.dormant.items.push(item)
      if (item.status !== 'failed') remaining--
    }
  }
  return result
}
