import { describeService } from '@/lib/telegram-fallback'
import type { ChatMessage } from '@/lib/claude'

export const RESUME = 'BOOKING:RESUME'
export const RESTART = 'BOOKING:RESTART'
export const EDIT_LOCATION = 'BOOKING:EDIT_LOCATION'
export const recoveryActions = [
  { title: '▶️ ဆက်လုပ်မယ်', payload: RESUME },
  { title: '🔄 အစကနေ ပြန်စမယ်', payload: RESTART },
]

const DAY = 24 * 60 * 60 * 1000

export function historyStart(createdAt?: string) {
  return new Date(Math.max(Date.parse(createdAt ?? '') || 0, Date.now() - DAY)).toISOString()
}

export function expiredDraft(updatedAt?: string | null) {
  return !!updatedAt && Date.now() - Date.parse(updatedAt) > DAY
}

// A reset must also stop the extractor from re-importing fields from an old transcript.
export function draftHistory(messages: ChatMessage[]) {
  const reset = messages.findLastIndex(m => m.role === 'user' &&
    (m.content === RESTART || isStartCommand(m.content)))
  return messages.slice(reset + 1)
}

export function isStartCommand(text: string) {
  return /^\/start(?:@\w+)?(?:\s|$)/i.test(text.trim())
}

export function isChatter(text: string) {
  // Match whole utterances: “Hi, 09…” or “Hello, tomorrow” can still answer a prompt.
  const plain = text.trim().replace(/(?:[\s!?.၊။️]|😊|🙏|👋)+$/, '').trim()
  return /^(?:(?:hi+|hello+|hey+)(?: there| again)?|good (?:morning|afternoon|evening)|how are you|what'?s up|thanks|thank you|bye|tell me a joke|are you there|lol|haha+)$/i.test(plain) ||
    /^(?:မင်္ဂလာပါ|ဟိုင်း|ဟယ်လို|ဟဲလို|နေကောင်းလား|ရှိလား|ကျေးဇူးပါ|ကျေးဇူးတင်ပါတယ်)(?:\s*(?:ရှင့်?|ရှင့်|ပါ|နော်|ဗျာ?|ခင်ဗျာ|မမ|အစ်မ|ညီမလေး))*$/.test(plain) ||
    (!plain && /👋|😊|🙏/.test(text))
}

export function wantsLocationEdit(text: string) {
  return /မှတ်တိုင်|တည်နေရာ|မြေပုံ|\b(?:pin|bus[ -]?stop|location|map)\b/i.test(text) &&
    (!/[?？]|လား|လဲ|ဘယ်|ဘာ|\b(?:why|where|what)\b/i.test(text) || /ပြင်|ပြောင်း|\b(?:edit|change|update)\b/i.test(text))
}

export function isPriceInquiry(text: string) {
  // ဈေးရှေ့ (in front of the market) is also a common landmark.
  return /^(?:စျေး|ဈေး)$|(?:စျေး|ဈေး)\s*(?:နှုန်း|ဘယ်|လေး|သိ|မေး|ပါ|လား|[?？])|ဘယ်လောက်|\b(?:prices?|pricing|costs?|rates?|how much)\b/i.test(text)
}

export function isBookingFAQ(text: string) {
  return isPriceInquiry(text) || /\b(?:cleaning supplies|supplies|worker options)\b|ပစ္စည်းတွေ|ဝန်ထမ်းရွေးချယ်မှု/i.test(text)
}

export function recoveryText(fields: Record<string, unknown>, answer = 'မင်္ဂလာပါရှင်။') {
  const service = typeof fields.service_type === 'string' ? describeService(fields.service_type) : ''
  const details = [service, fields.township, fields.date].filter(Boolean).join(' · ').replace(/\s+/g, ' ')
  return `${answer}\n\n${details ? `${details} အတွက် ` : ''}Booking လေး ဆက်လုပ်မလားရှင်။`
}
