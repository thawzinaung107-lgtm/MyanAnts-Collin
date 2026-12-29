import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { supabaseAdmin } from '@/lib/supabase'
import { downloadTelegramImage, type TelegramCallbackKeyboard as TelegramInlineKeyboardMarkup } from '@/lib/telegram'
import { PAYMENT_CHOICES, PAYMENT_DETAILS, type PaymentChoice } from '@/lib/payment-info'
import { formatPaymentDetail, getEnabledPaymentChoices, getPaymentSettingMap } from '@/lib/payment-settings'
import { SLIP_BUCKET } from '@/lib/payment-slips'
import { serviceKeyboard } from '@/lib/telegram-fallback'

const LIMIT = 5 * 1024 * 1024
const IMAGE_PROMPT = 'ငွေလွှဲပြေစာ Screenshot လေး ဒီမှာ ပို့ပေးပါရှင်'
const INVALID_IMAGE = 'JPG/PNG/WebP ပုံ (5 MB အထိ) နဲ့ ပြန်ပို့ပေးပါနော်။'
const SLIP_ERROR = 'ပြေစာ မသိမ်းနိုင်သေးပါဘူးရှင်။ ' + INVALID_IMAGE
const STALE_SLIP = 'ဒီရွေးချယ်မှုကို အသုံးပြုလို့ မရတော့ပါဘူးရှင်။ ပြေစာလက်ခံရရှိကြောင်း စာမရသေးရင် ပြေစာကို ပြန်ပို့ပေးပါနော်။'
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

export function paymentKeyboard(id: string, choices: PaymentChoice[] = PAYMENT_CHOICES): TelegramInlineKeyboardMarkup {
  const buttons = choices.map(text => ({ text, callback_data: `TG_PAY|${text}|${id}` }))
  return { inline_keyboard: [buttons.slice(0, 3), buttons.slice(3)] }
}

export async function paymentKeyboardFromDb(id: string): Promise<TelegramInlineKeyboardMarkup> {
  return paymentKeyboard(id, await getEnabledPaymentChoices())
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
  if (payload.startsWith('TG_PAY|slip|')) return selectSlipBooking(chatId, payload)
  const [, choice, id, ...extra] = payload.split('|')
  const choices = await getEnabledPaymentChoices()
  const method = choices.find(value => value === choice)
  if (!/^\d+$/.test(chatId) || !method || !id || !/^[\w-]+$/.test(id) || extra.length) return { text: STALE }
  try {
    const [row] = await pendingPayments(chatId, id)
    if (!row) return { text: STALE }
    if (row?.payment_slip_path) return { text: RECEIVED, relatedBookingId: id }
    const { data, error } = await updatePending(row, { telegram_payment_method: method }).select('id').maybeSingle()
    if (error) throw new Error('Payment selection failed')
    if (!data?.id) return { text: STALE }
    const settingMap = await getPaymentSettingMap()
    const details = method === 'Cash'
      ? CASH
      : (settingMap[method]?.method === method ? formatPaymentDetail(settingMap[method]) : PAYMENT_DETAILS[method]) + '\n' + IMAGE_PROMPT
    return {
      text: `Booking #${row?.booking_number} · ${row?.total_price.toLocaleString('en-US')} ကျပ်\n${details}`,
      relatedBookingId: id,
    }
  } catch {
    console.error('[Telegram] Payment selection failed')
    return { text: 'ငွေပေးချေနည်း မသိမ်းနိုင်သေးပါဘူးရှင်။ ခဏနေရင် ထပ်ရွေးပေးပါနော်။', markup: await paymentKeyboardFromDb(id) }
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
    .eq('telegram_payment_method', row?.telegram_payment_method).eq('total_price', row?.total_price)
    .select('id').maybeSingle()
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

function acceptsSlip(row: Pending) {
  return row?.telegram_payment_method && row?.telegram_payment_method !== 'Cash' && !row?.payment_slip_path
}

async function attachSlip(row: Pending, fileId: string): Promise<PaymentReply> {
  const stored = await storeSlip(row, fileId)
  return { text: stored ? RECEIVED : INVALID_IMAGE, relatedBookingId: row?.id }
}

// A button may reach another server instance. Store only a temporary attachment
// reference, separate from inbound update IDs, and keep file IDs out of buttons.
const SLIP_CHOICE = 'telegram_slip_choice'
const CHOICE_TTL = 24 * 60 * 60 * 1000

function removeSlipChoices(chatId: string) {
  return supabaseAdmin.from('external_messages').delete()
    .eq('channel', 'telegram').eq('message_type', SLIP_CHOICE).eq('sender_handle', chatId)
}

async function askSlipBooking(chatId: string, fileId: string, rows: Pending[]): Promise<PaymentReply> {
  const expired = await removeSlipChoices(chatId).lt('created_at', new Date(Date.now() - CHOICE_TTL).toISOString())
  if (expired.error) console.error('[Telegram] Expired slip choice cleanup failed')
  const token = randomUUID()
  const options = rows.map(row => ({
    id: row?.id, amount: row?.total_price, method: row?.telegram_payment_method,
  }))
  const { error } = await supabaseAdmin.from('external_messages').insert({
    channel: 'telegram', direction: 'inbound', sender_handle: chatId, message_type: SLIP_CHOICE,
    external_message_id: `slip:${token}`, received_at: new Date().toISOString(),
    text_body: JSON.stringify({ fileId, options }),
  })
  if (error) throw new Error('Could not save slip choices')
  return {
    text: 'ဒီငွေလွှဲပြေစာက ဘယ် Booking အတွက်လဲရှင်?',
    markup: { inline_keyboard: rows.map((row, index) => [{
      text: `#${row?.booking_number} · ${row?.total_price.toLocaleString('en-US')} ကျပ်`,
      callback_data: `TG_PAY|slip|${token}|${index}`,
    }]) },
  }
}

async function selectSlipBooking(chatId: string, payload: string): Promise<PaymentReply> {
  const match = payload.match(/^TG_PAY\|slip\|([a-f0-9-]{36})\|(\d{1,4})$/)
  if (!/^\d+$/.test(chatId) || !match) return { text: STALE_SLIP }
  try {
    // Consume this chat's temporary reference atomically, even if two buttons
    // are tapped together. The original Telegram message is never removed.
    const { data, error } = await removeSlipChoices(chatId)
      .eq('external_message_id', `slip:${match[1]}`).select('text_body,created_at').maybeSingle()
    if (error) throw new Error('Could not claim slip')
    if (!data?.text_body || !(Date.parse(data?.created_at) > Date.now() - CHOICE_TTL)) return { text: STALE_SLIP }
    const { fileId, options } = JSON.parse(data?.text_body)
    const option = options?.[Number(match[2])]
    if (!option?.id || !fileId) return { text: STALE_SLIP }
    const [row] = await pendingPayments(chatId, option.id)
    if (!row || row?.id !== option.id || !acceptsSlip(row) ||
        row?.total_price !== option.amount || row?.telegram_payment_method !== option.method) return { text: STALE_SLIP }
    return await attachSlip(row, fileId)
  } catch {
    console.error('[Telegram] Slip selection failed')
    return { text: SLIP_ERROR }
  }
}

export async function receiveSlip(chatId: string, message: SlipMessage): Promise<PaymentReply | null> {
  if (!/^\d+$/.test(chatId) || (message.from?.id !== undefined && String(message.from.id) !== chatId)) return null
  try {
    const rows = await pendingPayments(chatId)
    if (!rows.length) return { text: 'ငွေပေးချေမှု စောင့်နေတဲ့ Booking မရှိသေးပါရှင်', markup: serviceKeyboard() }
    const reference = message.reply_to_message?.text?.match(/Booking #([\w-]+)/i)?.[1] ??
      message.caption?.match(/\bMA-[\w-]+/i)?.[0]
    const eligible = rows.filter(acceptsSlip)
    // Never silently redirect a reply to a different booking.
    const referenced = reference ? rows.find(r => r?.booking_number === reference.toUpperCase()) : undefined
    if (reference && !referenced) return { text: 'ဒီ Booking အတွက် ငွေပေးချေမှု စောင့်မနေတော့ပါဘူးရှင်။' }
    const row = referenced ?? eligible[0] ?? rows.find(r => !r?.payment_slip_path && !r?.telegram_payment_method) ?? rows[0]
    const relatedBookingId = row?.id
    if (row?.payment_slip_path) return { text: RECEIVED, relatedBookingId }
    if (!row?.telegram_payment_method) return {
      text: `Booking #${row?.booking_number} အတွက် ငွေပေးချေနည်း အရင်ရွေးပေးပါရှင်။`,
      markup: await paymentKeyboardFromDb(row?.id), relatedBookingId,
    }
    if (row?.telegram_payment_method === 'Cash') return { text: CASH, relatedBookingId }
    const doc = message.document
    const file = doc ?? message.photo?.slice().sort((a, b) => b.width * b.height - a.width * a.height)[0]
    if (!file?.file_id || (file.file_size ?? 0) > LIMIT ||
        (doc?.mime_type && !['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'].includes(doc.mime_type))) {
      return { text: INVALID_IMAGE }
    }
    if (!referenced && eligible.length > 1) return await askSlipBooking(chatId, file.file_id, eligible)
    return await attachSlip(row, file.file_id)
  } catch {
    console.error('[Telegram] Slip processing failed')
    return { text: SLIP_ERROR }
  }
}
