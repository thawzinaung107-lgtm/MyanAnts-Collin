import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { supabaseAdmin } from '@/lib/supabase'
import { downloadTelegramImage, type TelegramInlineKeyboardMarkup } from '@/lib/telegram'
import { PAYMENT_CHOICES, PAYMENT_DETAILS, type PaymentChoice } from '@/lib/payment-info'
import { SLIP_BUCKET } from '@/lib/payment-slips'

const LIMIT = 5 * 1024 * 1024
const IMAGE_PROMPT = 'ငွေလွှဲပြီးရင် ငွေလွှဲပြေစာ Screenshot ကို ဓာတ်ပုံ သို့မဟုတ် JPG/PNG/WebP ဖိုင် (5 MB အထိ) အဖြစ် ပို့ပေးပါရှင်။'
const RECEIVED = 'လက်ခံရရှိပါပြီ၊ စစ်ဆေးပြီး အတည်ပြုပေးပါမယ်ရှင်။'
const CASH = 'ငွေသားဖြင့် ဝန်ထမ်းလာမှ ပေးပါရှင်။ ပြေစာပို့ရန် မလိုပါဘူးရှင်။'
const STALE = 'ဒီ Booking အတွက် ငွေပေးချေနည်း ရွေးလို့မရတော့ပါဘူးရှင်။'

type FileRef = { file_id: string; file_size?: number }
export type SlipMessage = {
  from?: { id?: number | string }
  photo?: Array<FileRef & { width: number; height: number }>
  document?: FileRef & { mime_type?: string; file_name?: string }
  caption?: string
  reply_to_message?: { text?: string }
}
type PaymentReply = { text: string; relatedBookingId?: string; markup?: TelegramInlineKeyboardMarkup }
type Pending = {
  id: string; booking_number: string; customer_id: string; total_price: number
  telegram_payment_method: PaymentChoice | null; payment_slip_path: string | null
}

export function paymentKeyboard(id: string): TelegramInlineKeyboardMarkup {
  const buttons = PAYMENT_CHOICES.map(text => ({ text, callback_data: `TG_PAY|${text}|${id}` }))
  return { inline_keyboard: [buttons.slice(0, 3), buttons.slice(3)] }
}

// A media update may have started a fresh conversation. Resolve ownership from the
// completed request, never from the active request or a phone number.
async function pendingPayments(chatId: string, id?: string) {
  const query = supabaseAdmin.from('bookings').select(`
    id, booking_number, customer_id, total_price, telegram_payment_method, payment_slip_path,
    requests:service_requests!inner(booking_id)
  `).eq('requests.source_channel', 'telegram').eq('requests.reply_channel_user_id', chatId)
    .eq('requests.conversation_state', 'completed').eq('payment_status', 'pending_verification')
    .is('payment_confirmed_at', null).neq('status', 'cancelled')
    .or('package_id.is.null,addons_total.gt.0').order('created_at', { ascending: false })
  if (id) query.eq('id', id)
  const { data, error } = await query.returns<Pending[]>()
  if (error) throw new Error('Pending payment lookup failed')
  return data ?? []
}

function updatePending(row: Pending, values: { telegram_payment_method?: PaymentChoice; payment_slip_path?: string }) {
  return supabaseAdmin.from('bookings').update(values)
    .eq('id', row?.id).eq('customer_id', row?.customer_id).neq('status', 'cancelled')
    .eq('payment_status', 'pending_verification').is('payment_confirmed_at', null).is('payment_slip_path', null)
}

export async function choosePayment(chatId: string, payload: string): Promise<PaymentReply> {
  const [, choice, id, ...extra] = payload.split('|')
  const method = PAYMENT_CHOICES.find(value => value === choice)
  if (!/^\d+$/.test(chatId) || !method || !id || !/^[\w-]+$/.test(id) || extra.length) return { text: STALE }
  try {
    const [row] = await pendingPayments(chatId, id)
    if (!row) return { text: STALE }
    if (row?.payment_slip_path) return { text: RECEIVED, relatedBookingId: id }
    const { data, error } = await updatePending(row, { telegram_payment_method: method }).select('id').maybeSingle()
    if (error) throw new Error('Payment selection failed')
    if (!data?.id) return { text: STALE }
    const details = method === 'Cash' ? CASH : PAYMENT_DETAILS[method] + '\n' + IMAGE_PROMPT
    return {
      text: `Booking #${row?.booking_number} · ${row?.total_price.toLocaleString('en-US')} ကျပ်\n${details}`,
      relatedBookingId: id,
    }
  } catch {
    console.error('[Telegram] Payment selection failed')
    return { text: 'ငွေပေးချေနည်း မသိမ်းနိုင်သေးပါဘူးရှင်။ ခဏနေရင် ထပ်ရွေးပေးပါနော်။', markup: paymentKeyboard(id) }
  }
}

async function storeSlip(row: Pending, fileId: string) {
  const bytes = await downloadTelegramImage(fileId, LIMIT)
  const image = sharp(bytes, { limitInputPixels: 24_000_000 })
  const { format } = await image.metadata()
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) return false
  const jpeg = await image.rotate().resize({ width: 2000, height: 2400, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88 }).toBuffer()
  if (jpeg.length > LIMIT) return false
  const path = `${row?.id}/${randomUUID()}.jpg`
  const bucket = supabaseAdmin.storage.from(SLIP_BUCKET)
  const uploaded = await bucket.upload(path, jpeg, { contentType: 'image/jpeg', upsert: false })
  if (uploaded.error) throw new Error('Slip upload failed')

  const { data, error } = await updatePending(row, { payment_slip_path: path })
    .eq('telegram_payment_method', row?.telegram_payment_method).select('id').maybeSingle()
  if (error || !data?.id) {
    // A competing upload, method change or ops confirmation may have won.
    const removed = await bucket.remove([path])
    if (removed.error) console.error('[Telegram] Unlinked slip cleanup failed')
    throw new Error('Slip link failed')
  }

  const task = await supabaseAdmin.from('ops_tasks').insert({
    type: 'payment_verification', booking_id: row?.id, customer_id: row?.customer_id,
    content: `Booking #${row?.booking_number} · ${row?.telegram_payment_method} ပြေစာ စစ်ဆေးရန်`,
    status: 'pending',
  })
  if (task.error) console.error('[Telegram] Slip review task failed')
  return true
}

export async function receiveSlip(chatId: string, message: SlipMessage): Promise<PaymentReply | null> {
  if (!/^\d+$/.test(chatId) || (message.from?.id !== undefined && String(message.from.id) !== chatId)) return null
  try {
    const rows = await pendingPayments(chatId)
    if (!rows.length) return null
    const reference = message.reply_to_message?.text?.match(/Booking #([\w-]+)/)?.[1] ??
      message.caption?.match(/\bMA-[\w-]+/i)?.[0]
    const row = reference ? rows.find(r => r?.booking_number === reference) : rows.length === 1 ? rows[0] : null
    if (!row) return { text: 'သက်ဆိုင်ရာ Booking နံပါတ်ပါတဲ့ ငွေပေးချေမှုစာကို Reply လုပ်ပြီး ပြေစာပို့ပေးပါရှင်။' }
    const relatedBookingId = row?.id
    if (row?.payment_slip_path) return { text: RECEIVED, relatedBookingId }
    if (!row?.telegram_payment_method) return {
      text: `Booking #${row?.booking_number} အတွက် ငွေပေးချေနည်း အရင်ရွေးပေးပါရှင်။`,
      markup: paymentKeyboard(row?.id), relatedBookingId,
    }
    if (row?.telegram_payment_method === 'Cash') return { text: CASH, relatedBookingId }
    const doc = message.document
    const file = doc ?? message.photo?.slice().sort((a, b) => b.width * b.height - a.width * a.height)[0]
    if (!file?.file_id || (file.file_size ?? 0) > LIMIT ||
        (doc?.mime_type && !['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'].includes(doc.mime_type))) {
      return { text: IMAGE_PROMPT, relatedBookingId }
    }
    const stored = await storeSlip(row, file.file_id)
    return { text: stored ? RECEIVED : IMAGE_PROMPT, relatedBookingId }
  } catch {
    console.error('[Telegram] Slip processing failed')
    return { text: 'ပြေစာ မသိမ်းနိုင်သေးပါဘူးရှင်။ JPG/PNG/WebP ပုံ (5 MB အထိ) နဲ့ ပြန်ပို့ပေးပါနော်။' }
  }
}
