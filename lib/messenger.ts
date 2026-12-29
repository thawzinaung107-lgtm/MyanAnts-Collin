/**
 * Facebook Messenger Send API helper
 * Docs: https://developers.facebook.com/docs/messenger-platform/send-messages
 */

import { PAYMENT_INFO_LINES } from '@/lib/payment-info'
import { formatBusStopQuickReplyLabel } from '@/lib/bus-stops'
import { supabaseAdmin } from './supabase'

const PAGE_ACCESS_TOKEN = process.env.MESSENGER_PAGE_ACCESS_TOKEN!
const MESSENGER_API_URL = 'https://graph.facebook.com/v19.0/me/messages'

export interface QuickReply {
  content_type: 'text' | 'user_phone_number' | 'user_email'
  title?: string
  payload?: string
}

export interface TextMessage {
  text: string
  quick_replies?: QuickReply[]
}

/**
 * Send a plain text message to a Messenger user.
 */
export async function sendText(recipientPsid: string, text: string): Promise<void> {
  await sendMessage(recipientPsid, { text })
}

/**
 * Send a text message with quick reply buttons.
 */
export async function sendTextWithQuickReplies(
  recipientPsid: string,
  text: string,
  quickReplies: QuickReply[]
): Promise<void> {
  await sendMessage(recipientPsid, { text, quick_replies: quickReplies.slice(0, 13).map(reply =>
    reply.title ? { ...reply, title: formatBusStopQuickReplyLabel(reply.title) } : reply) })
}

export async function sendUrlButton(recipientPsid: string, text: string, buttonTitle: string, url: string): Promise<void> {
  await sendMessage(recipientPsid, {
    attachment: { type: 'template', payload: { template_type: 'button', text, buttons: [{ type: 'web_url', title: buttonTitle, url }] } },
  })
}

/**
 * Send a typing indicator (on/off).
 */
export async function sendTypingIndicator(
  recipientPsid: string,
  action: 'typing_on' | 'typing_off'
): Promise<void> {
  await fetch(`${MESSENGER_API_URL}?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { id: recipientPsid },
      sender_action: action,
    }),
  })
}

/**
 * Core send function — wraps the Messenger Send API.
 */
async function sendMessage(recipientPsid: string, message: TextMessage | { attachment: unknown }): Promise<void> {
  const res = await fetch(`${MESSENGER_API_URL}?access_token=${PAGE_ACCESS_TOKEN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_type: 'RESPONSE',
      recipient: { id: recipientPsid },
      message,
    }),
  })

  const responseBody = await res.clone().json().catch(() => null)

  if (!res.ok) {
    await supabaseAdmin.from('webhook_error_log').insert({
      error_message: 'Messenger Send API request failed',
      error_stack: null,
      event_data: {
        recipientPsid,
        messageKeys: Object.keys(message),
        hasQuickReplies: !!(message as any).quick_replies,
        quickRepliesCount: (message as any).quick_replies?.length ?? 0,
        responseStatus: res.status,
        responseBody,
      },
    })
    const err = responseBody
    throw new Error(`Messenger API error: ${JSON.stringify(err)}`)
  }
}

// ── Webhook payload types ────────────────────────────────────────────────────

export interface MessengerWebhookEntry {
  id: string
  time: number
  messaging: MessengerEvent[]
}

export interface MessengerEvent {
  sender: { id: string }
  recipient: { id: string }
  timestamp: number
  message?: {
    mid: string
    text?: string
    quick_reply?: { payload: string }
    attachments?: { type: string; payload: unknown }[]
  }
  postback?: {
    title: string
    payload: string
  }
  read?: { watermark: number }
  delivery?: { watermark: number }
}

export interface MessengerWebhookBody {
  object: string
  entry: MessengerWebhookEntry[]
}

// ── Message templates ────────────────────────────────────────────────────────

const MMK = (n: number) => n.toLocaleString('en-US') + ' ks'

export const TEMPLATES = {
  // ── Existing templates (unchanged) ────────────────────────────────────────

  greeting: `မင်္ဂလာပါ! မြန်အံ့ Cleaning Service မှ ကြိုဆိုပါတယ်။\nဘယ်လို ဝန်ဆောင်မှု လိုချင်ပါသလဲ?`,

  bookingConfirmed: (params: {
    bookingNumber: string
    service: string
    date: string
    shift: string
    price: number
  }) =>
    `Booking တင်ပေးလိုက်ပါပြီ!\n` +
    `📋 Booking No: ${params.bookingNumber}\n` +
    `🧹 Service: ${params.service}\n` +
    `📅 ရက်: ${params.date}\n` +
    `⏰ အချိန်: ${params.shift}\n` +
    `💰 စျေးနှုန်း: ${params.price.toLocaleString()} ကျပ်\n\n` +
    `ဝန်ဆောင်မှုရက် မတိုင်ခင် ညနေ ၅:၃၀ မှာ အသေးစိတ် အကြောင်းကြားပေးပါမယ်နော်။`,

  humanHandoff: `ခဏစောင့်ပေးပါနော်၊ ဒီကိစ္စအတွက် team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်။`,

  // ── New templates ──────────────────────────────────────────────────────────

  /**
   * Full booking confirmation — sent after DB row is created.
   */
  bookingCreated: (params: {
    bookingNumber: string
    serviceName: string
    date: string           // e.g. "2026-03-27 (ကြာသပတေး)"
    shiftLabel: string     // e.g. "9:00 AM – 12:00 PM"
    township: string
    totalPrice: number
    sessionLabel?: string  // e.g. "Session 3/10 — 7 remaining"
  }) => {
    const lines = [
      `Booking တင်ပေးလိုက်ပါပြီ! ✅`,
      ``,
      `📋 Booking No: ${params.bookingNumber}`,
      `🧹 Service: ${params.serviceName}`,
      `📅 ရက်: ${params.date}`,
      `⏰ အချိန်: ${params.shiftLabel}`,
      `📍 မြို့နယ်: ${params.township}`,
      `💰 စျေးနှုန်း: ${MMK(params.totalPrice)}`,
    ]
    if (params.sessionLabel) lines.push(`📦 ${params.sessionLabel}`)
    lines.push(``, `ဝန်ဆောင်မှုရက် မတိုင်ခင် ညနေ ၅:၃၀ မှာ ဝန်ထမ်းအသေးစိတ် အကြောင်းကြားပေးပါမယ်နော်။`)
    return lines.join('\n')
  },

  confirmCard: (params: {
    name: string
    service: string
    teamSize: number
    date: string
    shift: string
    township: string
    busStop: string
    address: string
    servicePrice: number
    total: number
    packageLabel?: string
    showPaymentInfo?: boolean
  }) => {
    const lines = [
      `Booking အတည်ပြုရန်`,
      ``,
      `👤 ${params.name}`,
      `📋 ${params.service} x ${params.teamSize} ယောက်`,
      `📅 ${params.date} | ${params.shift}`,
      `📍 ${params.township}၊ ${params.busStop}`,
      `🏠 ${params.address}`,
      `───────────`,
      `ပစ္စည်း ငှါးမယ်လား?`,
      `───────────`,
      `💰 Service: ${MMK(params.servicePrice)}`,
    ]
    if (params.packageLabel) lines.push(`📦 ${params.packageLabel}`)
    lines.push(`စုစုပေါင်း: ${MMK(params.total)}`, `───────────`)
    if (params.showPaymentInfo !== false) {
      lines.push(...PAYMENT_INFO_LINES)
    }
    return lines.join('\n')
  },

  /**
   * Price quote shown before customer confirms. Includes breakdown.
   */
  priceQuote: (params: {
    serviceName: string
    date: string
    shiftLabel: string
    township: string
    basePrice: number
    urgentFee: number
    holidayFee: number
    addonsTotal: number
    discount: number
    totalPrice: number
    workerCount: number
    sessionLabel?: string
  }) => {
    const lines = [
      `✨ ဝန်ဆောင်မှု အသေးစိတ်:`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🧹 ${params.serviceName}`,
      `📅 ${params.date}`,
      `⏰ ${params.shiftLabel}`,
      `📍 ${params.township}`,
      ``,
      `💰 စျေးနှုန်းချိုးခွဲ:`,
      `   Base: ${MMK(params.basePrice)}`,
    ]
    if (params.urgentFee) lines.push(`   ⚡ Urgent Fee: ${MMK(params.urgentFee)}`)
    if (params.holidayFee) lines.push(`   🎉 Holiday Fee: ${MMK(params.holidayFee)}`)
    if (params.addonsTotal) lines.push(`   🛠 Add-ons: ${MMK(params.addonsTotal)}`)
    if (params.discount)   lines.push(`   💚 Package Discount: -${MMK(params.discount)}`)
    lines.push(`   ─────────────────────`)
    lines.push(`   စုစုပေါင်း: ${MMK(params.totalPrice)}`)
    if (params.sessionLabel) lines.push(``, `📦 ${params.sessionLabel}`)
    lines.push(``, `ဝန်ထမ်း ${params.workerCount} ယောက် ရရှိနိုင်ပါတယ်။`)
    lines.push(``, `အတည်ပြုမလား?`)
    return lines.join('\n')
  },

  /**
   * Error: 8hr service requires 48hr advance booking.
   */
  error48Hr: (serviceName: string) =>
    `${serviceName} ဝန်ဆောင်မှုအတွက် အနည်းဆုံး ၄၈ နာရီ ကြိုတင် booking လုပ်ရပါမယ်။\n` +
    `ကျေးဇူးပြုပြီး နောင် ၂ ရက် (သို့မဟုတ်) ပိုနောက်ကျတဲ့ ရက်တစ်ရက် ရွေးပေးပါ။`,

  /**
   * Error: no workers available for the requested date/shift/tier.
   */
  errorNoWorkers: (date: string, shiftLabel: string) =>
    `ဆောရီပါ — ${date} ${shiftLabel} မှာ ဝန်ထမ်း မရရှိနိုင်ပါဘူး။\n` +
    `အချိန် (သို့မဟုတ်) ရက် ပြောင်းကြည့်ပါ? ကျွန်မ စစ်ပေးပါမယ်ရှင်။`,

  /**
   * Formatted price list for inquiry responses.
   */
  priceList: (params: {
    services: { name: string; tier: string; duration_hours: number; base_price: number; weekend_price: number | null }[]
    addons: { name: string; price: number }[]
    urgentFee: number
  }) => {
    const lines = [
      `မြန်အံ့ ဝန်ဆောင်မှု စျေးနှုန်းများ 🧹`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      ``,
      `📋 တစ်ကြိမ်ချင်း ဝန်ဆောင်မှုများ:`,
    ]
    for (const s of params.services) {
      const tier = s.tier === 'vip' ? '⭐ VIP' : 'Standard'
      const hr = s.duration_hours === 8 ? '8hr' : '3hr'
      lines.push(`  • ${hr} ${tier} — ${MMK(s.base_price)}`)
      if (s.weekend_price) lines.push(`    (စနေ/တနင်္ဂနွေ: ${MMK(s.weekend_price)})`)
    }
    if (params.addons.length) {
      lines.push(``, `🛠 Add-ons:`)
      for (const a of params.addons) {
        lines.push(`  • ${a.name} — ${MMK(a.price)}`)
      }
    }
    lines.push(
      ``,
      `⚡ Urgent Fee (same-day): ${MMK(params.urgentFee)}`,
      `👥 Team: headcount x full price`,
      ``,
      `Booking ချင်ရင် ဘာ ဝန်ဆောင်မှု လိုချင်ပါသလဲ? ကျွန်မ စစ်ပေးပါမယ်ရှင်!`
    )
    return lines.join('\n')
  },

  /**
   * Service type selection quick reply prompt.
   */
  askServiceType: `ဘာ ဝန်ဆောင်မှု ချင်ပါသလဲ?`,

  /**
   * Shift selection quick reply prompt.
   */
  askShift: `ဘယ်ဆိုင်း ချင်ပါသလဲ? (3hr ဝန်ဆောင်မှုအတွက်)`,

  askAddressWithBusStop:
    `မြို့နယ်၊ အနီးဆုံးကားမှတ်တိုင်နဲ့ လိပ်စာ ပြောပြပေးပါ\n` +
    `ဥပမာ: ဗဟန်း၊ ရွှေတိဂုံဘုရားမှတ်တိုင်၊ အမှတ်(၁၂) ဗိုလ်ချုပ်လမ်း`,

  /**
   * Cancellation acknowledged.
   */
  cancelAck: `ရပါပြီ! Booking ကို ဖျက်ပေးလိုက်ပါပြီ။ ထပ်လိုချင်ရင် ပြောပေးပါ။`,

  /**
   * Complaint received — flag for human handoff.
   */
  complaintAck:
    `ဆောရီပါ — ဒီကိစ္စနဲ့ ပတ်သက်ပြီး team ကနေ မကြာမီ ဆက်သွယ်ပေးပါမယ်။\n` +
    `ခဏစောင့်ပေးပါနော်။`,
}
