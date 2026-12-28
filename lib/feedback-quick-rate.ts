import type { TelegramInlineKeyboardMarkup } from '@/lib/telegram'

export const QUICK_RATE_PREFIX = 'RATE:'
export type QuickRating = 1 | 2 | 3 | 4 | 5
type Channel = 'telegram' | 'messenger'
type Booking = { id: string; booking_number: string; customer_id: string; feedback_received_at: string | null; customers: { id: string; name: string | null; phone: string | null; telegram_chat_id: string | null; messenger_psid: string | null } | null; assignments: { worker_id: string | null; is_lead: boolean }[] | null }
export type QuickRateResult = { ok: false; reason: 'not_found_or_mismatch' } | { ok: true; alreadyRated: boolean; rating: QuickRating; bookingNumber: string; lowRating?: boolean }
export type QuickRateDeps = {
  getBooking: (id: string) => Promise<Booking | null>
  hasFeedback: (id: string, number: string) => Promise<boolean>
  insertFeedback: (row: { booking_id: string; worker_id: string | null; rating: QuickRating; source: Channel; customer_phone: string | null }) => Promise<'inserted' | 'duplicate'>
  markReceived: (id: string, at: string) => Promise<void>
  recalculate: (id: string) => Promise<void>
  createTask: (task: { type: string; booking_id: string; customer_id: string; customer_phone: string | null; content: string; reason: string; status: 'pending' }) => Promise<void>
}

export function buildQuickRatePayload(bookingId: string, rating: QuickRating): string { return `${QUICK_RATE_PREFIX}${bookingId}:${rating}` }
export function parseQuickRatePayload(payload: string): { bookingId: string; rating: QuickRating } | null {
  const match = /^RATE:([^:\s]+):([1-5])$/.exec(payload)
  return match && match[0] === payload ? { bookingId: match[1], rating: Number(match[2]) as QuickRating } : null
}
const ratings: QuickRating[] = [5, 4, 3, 2, 1]
export function buildTelegramStarKeyboard(bookingId: string): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: [ratings.map(rating => ({ text: `⭐ ${rating}`, callback_data: buildQuickRatePayload(bookingId, rating) }))] }
}
export function buildMessengerStarQuickReplies(bookingId: string) {
  const labels = ['အရမ်းကောင်း', 'ကောင်း', 'ပုံမှန်', 'ညံ့', 'အလွန်ညံ့']
  return ratings.map((rating, i) => ({ content_type: 'text' as const, title: `⭐ ${rating} ${labels[i]}`, payload: buildQuickRatePayload(bookingId, rating) }))
}

async function defaultDeps(): Promise<QuickRateDeps> {
  const { supabaseAdmin: db } = await import('@/lib/supabase')
  const { recalculateWorkerAvgRating } = await import('@/lib/feedback-server')
  return {
    async getBooking(id) {
      const { data, error } = await db.from('bookings').select('id,booking_number,customer_id,feedback_received_at,customers(id,name,phone,telegram_chat_id,messenger_psid),assignments:booking_assignments(worker_id,is_lead)').eq('id', id).maybeSingle()
      if (error) throw new Error(error.message)
      return data as unknown as Booking | null
    },
    async hasFeedback(id, number) {
      for (const [table, column, value] of [['order_feedback', 'booking_id', id], ['worker_feedback', 'booking_id', id], ['feedback', 'order_number', number]]) {
        const { data, error } = await db.from(table).select('id').eq(column, value).limit(1).maybeSingle()
        if (error) throw new Error(error.message)
        if (data?.id) return true
      }
      return false
    },
    async insertFeedback(row) {
      const { error } = await db.from('order_feedback').insert(row)
      if (error?.code === '23505') return 'duplicate'
      if (error) throw new Error(error.message)
      return 'inserted'
    },
    async markReceived(id, at) { const { error } = await db.from('bookings').update({ feedback_received_at: at }).eq('id', id); if (error) throw new Error(error.message) },
    recalculate: recalculateWorkerAvgRating,
    // The database trigger inserts the alert atomically with order_feedback.
    async createTask() {},
  }
}

export async function recordQuickFeedback(input: { bookingId: string; rating: QuickRating; channel: Channel; senderId: string | number; deps?: QuickRateDeps }): Promise<QuickRateResult> {
  const { bookingId, rating, channel, senderId } = input
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Invalid rating')
  const deps = input.deps ?? await defaultDeps()
  const booking = await deps.getBooking(bookingId)
  const customer = booking?.customers
  const owner = channel === 'telegram' ? customer?.telegram_chat_id : customer?.messenger_psid
  if (!booking?.id || !customer?.id || owner == null || String(owner) !== String(senderId)) return { ok: false, reason: 'not_found_or_mismatch' }
  const bookingNumber = booking?.booking_number
  const duplicate = { ok: true as const, alreadyRated: true, rating, bookingNumber }
  if (booking?.feedback_received_at || await deps.hasFeedback(bookingId, bookingNumber)) return duplicate
  const workerId = (booking?.assignments?.find(a => a?.is_lead && a?.worker_id) ?? booking?.assignments?.find(a => a?.worker_id))?.worker_id ?? null
  if (await deps.insertFeedback({ booking_id: bookingId, worker_id: workerId, rating, source: channel, customer_phone: customer?.phone ?? null }) === 'duplicate') return duplicate
  await deps.markReceived(bookingId, new Date().toISOString())
  if (workerId) { try { await deps.recalculate(workerId) } catch (error) { console.error('Quick feedback KPI recalculation failed', error) } }
  if (rating <= 3) await deps.createTask({ type: 'low_rating_followup', booking_id: bookingId, customer_id: customer.id, customer_phone: customer?.phone ?? null, content: `Booking #${bookingNumber} — Customer rated ${rating}★ via ${channel} (ချက်ချင်း ဆက်သွယ်စစ်ဆေးရန်)`, reason: `Low quick-rate feedback (${rating}★)`, status: 'pending' })
  return { ok: true, alreadyRated: false, rating, bookingNumber, lowRating: rating <= 3 }
}

export function buildQuickRateReplyText(result: QuickRateResult): string {
  if (!result.ok) return 'ဒီ booking အတွက် အဆင့်သတ်မှတ်ချက်ကို စစ်ဆေးမရပါဘူးရှင်။'
  if (result.alreadyRated) return 'ဒီ booking အတွက် အဆင့်သတ်မှတ်ချက်ကို မှတ်တမ်းတင်ပြီးသားပါရှင်။ ကျေးဇူးတင်ပါတယ်နော်။'
  if (result.rating >= 4) return `${result.rating}★ ပေးတဲ့အတွက် ကျွန်မတို့ ကျေးဇူးအများကြီးတင်ပါတယ်ရှင်။`
  return `${result.rating}★ နဲ့ အသိပေးတဲ့အတွက် ကျေးဇူးတင်ပါတယ်ရှင်။ အဆင်မပြေမှုအတွက် ကျွန်မတို့ တောင်းပန်ပါတယ်နော်။ Operations team က ဆက်သွယ်စစ်ဆေးပေးပါမယ်ရှင်။ အသေးစိတ် ပြောပြလိုပါက စာရိုက်ပို့ပေးနိုင်ပါတယ်နော်။`
}
