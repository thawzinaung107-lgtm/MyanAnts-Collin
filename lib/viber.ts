/**
 * Viber Bot API helper
 * Docs: https://developers.viber.com/docs/api/rest-bot-api/
 */

const VIBER_AUTH_TOKEN = process.env.VIBER_AUTH_TOKEN!
const VIBER_API_URL = 'https://chatapi.viber.com/pa'

export interface ViberKeyboardButton {
  Columns: number // 1–6
  Rows: number
  Text: string
  TextSize?: 'small' | 'medium' | 'large'
  ActionType: 'reply' | 'open-url'
  ActionBody: string
  BgColor?: string
}

export interface ViberKeyboard {
  Type: 'keyboard'
  DefaultHeight?: boolean
  Buttons: ViberKeyboardButton[]
}

/**
 * Send a plain text message to a Viber user.
 */
export async function sendText(viberId: string, text: string): Promise<void> {
  await sendMessage(viberId, { type: 'text', text })
}

/**
 * Send a text message with a quick-reply keyboard.
 */
export async function sendTextWithKeyboard(
  viberId: string,
  text: string,
  keyboard: ViberKeyboard
): Promise<void> {
  await sendMessage(viberId, { type: 'text', text, keyboard })
}

/**
 * Send job offer (Stage 1) to a worker.
 * Worker only sees: date, shift, service type, township — NOT address or customer details.
 */
export async function sendJobOffer(
  viberId: string,
  params: {
    date: string // e.g. "၂၀၂၆ မတ် ၂၇"
    day: string // e.g. "သောကြာ"
    shift: string // e.g. "9:00 AM - 12:00 PM"
    serviceType: string // e.g. "3hr Standard"
    township: string // e.g. "Hlaing"
    bookingId: string // used in reply payload
  }
): Promise<void> {
  const text =
    `အလုပ် အသစ် ရှိပါတယ်!\n` +
    `📅 ${params.date} (${params.day})\n` +
    `⏰ ${params.shift}\n` +
    `🧹 ${params.serviceType}\n` +
    `📍 ${params.township}`

  const keyboard: ViberKeyboard = {
    Type: 'keyboard',
    DefaultHeight: true,
    Buttons: [
      {
        Columns: 3,
        Rows: 1,
        Text: 'OK သွားမယ်',
        ActionType: 'reply',
        ActionBody: `ACCEPT:${params.bookingId}`,
        BgColor: '#4CAF50',
      },
      {
        Columns: 3,
        Rows: 1,
        Text: 'မရဘူး',
        ActionType: 'reply',
        ActionBody: `REJECT:${params.bookingId}`,
        BgColor: '#F44336',
      },
    ],
  }

  await sendTextWithKeyboard(viberId, text, keyboard)
}

/**
 * Send job confirmation (Stage 2) after worker accepts.
 */
export async function sendJobConfirmed(
  viberId: string,
  params: {
    date: string
    day: string
    shift: string
    serviceType: string
    township: string
  }
): Promise<void> {
  const text =
    `အတည်ပြုပြီးပါပြီ!\n` +
    `📅 ${params.date} (${params.day}) - ${params.shift}\n` +
    `🧹 ${params.serviceType}\n` +
    `📍 ${params.township}\n` +
    `ညနေ ၅:၃၀ မှာ လိပ်စာ အပြည့်အစုံ ပို့ပေးပါမယ်။`

  await sendText(viberId, text)
}

/**
 * Send full job details (Stage 3) at 5:30 PM the day before service.
 * This is the ONLY time address and customer phone are revealed to the worker.
 */
export async function sendJobDetails(
  viberId: string,
  params: {
    date: string
    shift: string
    fullAddress: string
    customerPhone: string
    specialNotes?: string
  }
): Promise<void> {
  const notes = params.specialNotes ? `📝 မှတ်ချက်: ${params.specialNotes}\n` : ''
  const text =
    `မနက်ဖြန် အလုပ်အတွက် အသေးစိတ်:\n` +
    `📅 ${params.date} - ${params.shift}\n` +
    `📍 လိပ်စာ: ${params.fullAddress}\n` +
    `📞 Customer ဖုန်း: ${params.customerPhone}\n` +
    `${notes}\n` +
    `အဆင်ပြေပါစေ!`

  await sendText(viberId, text)
}

/**
 * Send weekly availability request (every Sunday 6 PM).
 */
export async function sendAvailabilityRequest(
  viberId: string,
  workerName: string
): Promise<void> {
  const text =
    `မင်္ဂလာပါ ${workerName}၊\n` +
    `လာမယ့်အပတ် ဘယ်ရက်တွေ အလုပ်ဆင်းနိုင်မလဲ?\n` +
    `ရက်တွေ ရွေးပေးပါ။`

  const days = ['တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ']
  const payloads = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

  const keyboard: ViberKeyboard = {
    Type: 'keyboard',
    DefaultHeight: false,
    Buttons: days.map((day, i) => ({
      Columns: 2,
      Rows: 1,
      Text: day,
      ActionType: 'reply' as const,
      ActionBody: `AVAIL:${payloads[i]}`,
    })),
  }

  await sendTextWithKeyboard(viberId, text, keyboard)
}

/**
 * Core send function — wraps the Viber Bot API.
 * NOTE: All worker communication is 1:1 DM only. No group messages ever.
 */
async function sendMessage(
  viberId: string,
  message: { type: string; text: string; keyboard?: ViberKeyboard }
): Promise<void> {
  const body = {
    receiver: viberId,
    min_api_version: 1,
    sender: {
      name: 'MyanAnts Worker Bot',
    },
    type: message.type,
    text: message.text,
    ...(message.keyboard ? { keyboard: message.keyboard } : {}),
  }

  const res = await fetch(`${VIBER_API_URL}/send_message`, {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': VIBER_AUTH_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.json()
    throw new Error(`Viber API error: ${JSON.stringify(err)}`)
  }

  const data = await res.json()
  if (data.status !== 0) {
    throw new Error(`Viber API returned status ${data.status}: ${data.status_message}`)
  }
}

// ── Webhook payload types ────────────────────────────────────────────────────

export interface ViberWebhookEvent {
  event: 'message' | 'delivered' | 'seen' | 'conversation_started' | 'subscribed' | 'unsubscribed'
  timestamp: number
  message_token?: number
  sender?: {
    id: string
    name: string
    avatar?: string
  }
  message?: {
    type: 'text' | 'picture' | 'video' | 'file'
    text?: string
    tracking_data?: string
  }
}
