import { fetchPricingData, getPricingSettings } from '@/lib/booking-engine'
import { choosePayment, paymentKeyboardFromDb, receiveSlip, type SlipMessage } from '@/lib/telegram-payment'
import { timingSafeEqual } from 'node:crypto'
import { extractBookingIntentFromHistory, chat, buildMessengerSystemPrompt, type BookingIntent, type ChatMessage } from '@/lib/claude'
import { answerCallbackQuery, sendChatAction, sendMessage, type TelegramInlineKeyboardMarkup, type TelegramReplyMarkup } from '@/lib/telegram'
import {
  createTelegramBooking,
  formatDateLabel,
  getMissingTelegramBookingFields,
  getNextMissingTelegramBookingField,
  loadTelegramProfile,
  saveTelegramProfile,
  type TelegramProfile,
  needsTelegramPayment,
  prepareTelegramBooking,
  TELEGRAM_BOOKING_FIELD_KEYS,
  telegramBookingFieldKeyForLabel,
  type TelegramBookingDraft,
  type TelegramBookingFieldKey,
  type TelegramBookingFields,
} from '@/lib/telegram-booking'
import {
  AI_UNAVAILABLE_LINE,
  AVAILABILITY_LINE,
  describeService,
  deterministicAnswerFor,
  extractKeywordFields,
  keyboardForField,
  looksLikeBookingRequest,
  looksLikeQuestion,
  matchTypedDate,
  parseFieldCallback,
  resolveDateToken,
  serviceKeyboard,
  SERVICE_PRICE_LINES,
  type TelegramFieldCallback,
} from '@/lib/telegram-fallback'
import { sanitizePhone, toAsciiDigits } from '@/lib/phone-utils'
import { QUICK_RATE_PREFIX, parseQuickRatePayload, recordQuickFeedback, buildQuickRateReplyText } from '@/lib/feedback-quick-rate'
import { supabaseAdmin } from '@/lib/supabase'
import { getBusStopById, getFeaturedBusStopsByTownship } from '@/lib/bus-stops'
import {
  draftHistory, EDIT_LOCATION, expiredDraft, historyStart, isBookingFAQ, isChatter, isStartCommand,
  recoveryActions, recoveryText, RESTART, RESUME, wantsLocationEdit,
} from '@/lib/booking-recovery'
import {
  bookingArea, clearLocation, LOCATION_ACK, MANUAL_PROMPT, prepareLocationPrompt,
  privateAddress, setLocation, STALE_CHOICE, telegramLocationKeyboard, validMyanmarCoordinates,
} from '@/lib/location-prompt'
import type { Booking } from '@/types/database'
import type { InsertMessageLog } from '@/types/database'

const HISTORY_WINDOW = 10
const TELEGRAM_CHANNEL = 'telegram' as const
const CONFIRM_CALLBACK = 'TG_BOOKING_CONFIRM'
const EDIT_CALLBACK = 'TG_BOOKING_EDIT'

/** Sent when processing fails unexpectedly — the customer is never left without a reply. */
const FALLBACK_REPLY = 'ခဏစောင့်ပေးပါနော်ရှင်၊ ကျွန်မတို့ team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်ရှင်။'

/** Photos, stickers and voice notes get this instead of silence. */
const NON_TEXT_REPLY = 'စာသား (text) နဲ့ပဲ ပြန်ပို့ပေးပါရှင်။ Booking လုပ်ချင်ရင် "အကူခေါ်ချင်တယ်" လို့ ရေးပို့ပြီး ဝန်ဆောင်မှု ရွေးပေးပါ။'

/** One question per field, in the bot's female voice (ကျွန်မ / ရှင် / နော် / ပါ). */
const FIELD_QUESTIONS: Record<TelegramBookingFieldKey, string> = {
  service_type: 'ဘယ်ဝန်ဆောင်မှု အမျိုးအစား လိုချင်ပါသလဲရှင်?',
  date: 'ဘယ်ရက် လိုချင်တာလဲရှင်?',
  shift: 'ဘယ်အချိန်ဆိုင်း လိုချင်တာလဲရှင်?',
  township: 'ဘယ်မြို့နယ်မှာ ဝန်ဆောင်မှုယူမလဲရှင်?',
  address: 'ဝန်ဆောင်မှုပေးမည့် လိပ်စာလေး ပြောပြပေးပါရှင်?',
  bus_stop: 'အနီးဆုံးကားမှတ်တိုင်လေး ပြောပြပေးပါရှင်?',
  customer_name: 'အမည်လေး ပြောပြပေးပါရှင်?',
  phone: 'ဆက်သွယ်ရန် 09 နဲ့ စတဲ့ ဖုန်းနံပါတ်လေး ပြောပြပေးပါရှင်?',
}

const SHIFT_ACK_LABELS: Record<string, string> = {
  morning: 'မနက်ဆိုင်း (9AM-12PM)',
  noon: 'နေ့ဆိုင်း (2PM-5PM)',
  full_day: 'တစ်နေ့တာ (9AM-5PM)',
}

export interface TelegramUpdate {
  update_id?: number
  message?: SlipMessage & {
    message_id?: number
    chat?: { id?: number | string; type?: string }
    text?: string
    location?: { latitude: number; longitude: number }
    date?: number
  }
  callback_query?: {
    id?: string
    data?: string
    from?: { id?: number | string }
    message?: {
      message_id?: number
      chat?: { id?: number | string; type?: string }
      date?: number
    }
  }
}

interface TelegramExternalMessage {
  channel: typeof TELEGRAM_CHANNEL
  external_message_id: string
  sender_handle: string
  text_body: string
  received_at: string
  direction: 'inbound'
  message_type: 'text' | 'callback_query'
}

interface TelegramServiceRequest {
  is_bot_paused?: boolean
  created_at?: string
  updated_at?: string
  id: string
  ai_reply_count?: number | null
  conversation_state?: string | null
  status?: string | null
  customer_id?: string | null
  booking_id?: string | null
  collected_fields_json?: Record<string, unknown> | null
}

interface TelegramWebhookResult {
  status: number
  body: { status: string; response_time_ms?: number }
}

export interface TelegramWebhookDependencies {
  featuredStops?: typeof getFeaturedBusStopsByTownship
  findStop?: typeof getBusStopById
  findExternalMessage: (externalMessageId: string) => Promise<boolean>
  insertExternalMessage: (message: TelegramExternalMessage) => Promise<{ duplicate?: boolean; error?: string }>
  logMessage: (entry: InsertMessageLog) => Promise<{ error?: string }>
  findServiceRequest: (chatId: string, includeClosed?: boolean) => Promise<TelegramServiceRequest | null>
  createServiceRequest: (chatId: string) => Promise<TelegramServiceRequest | null>
  loadConversationHistory: (chatId: string, since?: string) => Promise<ChatMessage[]>
  updateServiceRequest: (id: string, updates: Record<string, unknown>, expectedReplyCount?: number) => Promise<{ error?: string; stale?: boolean }>
  claimBookingConfirmation: (id: string, expectedReplyCount?: number) => Promise<boolean>
  extractIntent: (history: ChatMessage[], text: string) => Promise<BookingIntent | null>
  generateReply: (history: ChatMessage[], text: string) => Promise<string>
  sendReply: (chatId: string, text: string, replyMarkup?: TelegramReplyMarkup) => Promise<void>
  /** Optional: show "typing…" before the reply. A failure here never blocks the reply. */
  sendChatAction?: (chatId: string) => Promise<void>
  answerCallbackQuery?: (callbackQueryId: string, text?: string) => Promise<void>
  prepareBooking?: (chatId: string, fields: TelegramBookingFields) => Promise<TelegramBookingDraft>
  createBooking?: (customerId: string, draft: TelegramBookingDraft) => Promise<Booking>
  loadProfile?: typeof loadTelegramProfile
  saveProfile?: typeof saveTelegramProfile
  choosePayment?: typeof choosePayment
  receiveSlip?: typeof receiveSlip
  logError: (message: string, context: Record<string, unknown>) => Promise<void>
}

interface CallbackResult {
  text: string
  removeLocationKeyboard?: boolean
  markup?: TelegramInlineKeyboardMarkup
  relatedBookingId?: string
  requestFinalized?: boolean
}

interface CollectionResult {
  text: string
  markup?: TelegramInlineKeyboardMarkup
  fields: Record<string, unknown>
  /** True when this function already wrote the fields (confirmation card). */
  persisted: boolean
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Error logging must never be the reason a customer gets no reply. */
async function safeLogError(
  deps: TelegramWebhookDependencies,
  message: string,
  context: Record<string, unknown>,
): Promise<void> {
  try {
    await deps.logError(message, context)
  } catch {
    /* the reply matters more than the log row */
  }
}

function telegramWelcomeMessage(): string {
  return [
    'မင်္ဂလာပါရှင်! မြန်အံ့ Home Service ကနေ ကြိုဆိုပါတယ်ရှင်။',
    '',
    'ဝန်ဆောင်မှုနှင့် ဈေးနှုန်းများ:',
    ...SERVICE_PRICE_LINES,
    '',
    'Booking တင်ချင်ရင် လိုချင်တဲ့ ဝန်ဆောင်မှုကို ရွေးပေးပါရှင်။',
  ].join('\n')
}

function isBookingIntent(intent: BookingIntent | null): boolean {
  return intent?.intent === 'booking' || intent?.intent === 'rebook'
}

/** Side questions (inquiry / other) asked while a booking is still being collected. */
function isSideQuestionIntent(intent: BookingIntent | null): boolean {
  return intent?.intent === 'inquiry' || intent?.intent === 'other'
}

function isActiveBookingRequest(request: TelegramServiceRequest): boolean {
  return !isFinalizedRequest(request) && request.conversation_state !== 'confirming' &&
    (request.conversation_state === 'collecting' || Boolean(request.collected_fields_json?.service_type))
}

function isFinalizedRequest(request: TelegramServiceRequest): boolean {
  return Boolean(request.booking_id) ||
    ['completed', 'cancelled', 'closed', 'handed_off'].includes(request.conversation_state ?? '')
}

async function resetDraft(request: TelegramServiceRequest, deps: TelegramWebhookDependencies) {
  const updates = {
    collected_fields_json: {}, original_extracted_json: null, conversation_state: 'new',
    ai_reply_count: (request.ai_reply_count ?? 0) + 1, updated_at: new Date().toISOString(),
  }
  const result = await deps.updateServiceRequest(request.id, updates, request.ai_reply_count ?? undefined)
  if (result.error) throw new Error(result.error)
  if (result.stale) throw new SupersededProfileTurn()
  Object.assign(request, updates)
}

function recoveryKeyboard(): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: [recoveryActions.map(({ title, payload }) => ({ text: title, callback_data: payload }))] }
}

function externalMessageId(updateId: number): string {
  return `telegram:${updateId}`
}

function hasTelegramSecret(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false
  const providedBuffer = Buffer.from(provided, 'utf8')
  const expectedBuffer = Buffer.from(expected, 'utf8')
  if (providedBuffer.length !== expectedBuffer.length) return false
  return timingSafeEqual(providedBuffer, expectedBuffer)
}

export const verifyTelegramSecret = hasTelegramSecret

// ── Field capture ─────────────────────────────────────────────────────────────

/**
 * Name and phone from plain text. A question is never stored as a field value.
 * `awaitingKey` is the field the bot asked for last, if it maps to a known field.
 */
function applyContactHeuristics(
  fields: Record<string, unknown>,
  messageText: string,
  awaitingKey: TelegramBookingFieldKey | undefined,
): void {
  if (looksLikeQuestion(messageText)) return
  const text = toAsciiDigits(messageText)

  const phoneMatch = text.match(/(?<!\d)09(?:[\s-]?\d){7,9}(?!\d)/)
  if (phoneMatch?.[0]) {
    fields.phone = phoneMatch[0].replace(/[\s-]/g, '')
  }

  const withoutPhone = phoneMatch ? text.replace(phoneMatch[0], ' ') : text
  const nameRemainder = withoutPhone
    .replace(/(?:အမည်|နာမည်|name)\s*[:：-]?/gi, ' ')
    .replace(/(?:ဖုန်းနံပါတ်|ဖုန်း|phone)\s*[:：-]?/gi, ' ')
    .replace(/[၊,၊။:：-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (nameRemainder && ((!fields.customer_name && (phoneMatch || awaitingKey === 'customer_name')) ||
      /^(?:အမည်|နာမည်|name)\s*[:：-]?/i.test(text.trim()))) {
    fields.customer_name = nameRemainder
  }
  if (awaitingKey === 'customer_name' && !fields.customer_name && text.trim()) {
    fields.customer_name = text.trim().replace(/^(?:အမည်|နာမည်|name)\s*[:：-]?\s*/i, '').trim()
  }
}

function mergeIntentFields(
  existing: Record<string, unknown>,
  intent: BookingIntent | null,
  messageText = '',
): Record<string, unknown> {
  const fields: Record<string, unknown> = { ...existing }
  if (intent?.service_type) fields.service_type = intent.service_type
  // An explicit date reply takes precedence over a missing or guessed AI date.
  const expectingDate = getNextMissingTelegramBookingField(fields)?.key === 'date'
  const typed = expectingDate && !looksLikeQuestion(messageText) ? matchTypedDate(messageText) : undefined
  const date = typed === undefined ? intent?.date : typed
  if (date) fields.date = date
  if (intent?.shift) fields.shift = intent.shift
  if (intent?.township) fields.township = intent.township
  if (intent?.bus_stop && !existing.location_source) fields.bus_stop = intent.bus_stop
  if (intent?.address) fields.address = intent.address
  if (intent?.team_size) fields.team_size = intent.team_size
  if (!existing.customer_name && intent?.customer_name) fields.customer_name = intent.customer_name
  if (!existing.phone && intent?.phone) fields.phone = intent.phone

  // A side question is answered by the AI, never parsed as a name/phone answer —
  // otherwise the question text itself would be stored as the customer's name.
  if (isSideQuestionIntent(intent)) return fields

  applyContactHeuristics(fields, messageText, telegramBookingFieldKeyForLabel(existing.awaiting_field))
  return fields
}

function questionForMissingField(field: string): string {
  return FIELD_QUESTIONS[field as TelegramBookingFieldKey]
    ?? `Booking အတွက် ${field} အချက်အလက်လေး ပြောပြပေးပါရှင်?`
}

// ── Natural-language replies ──────────────────────────────────────────────────

function maskedPhone(phone: string): string {
  return `09•••${sanitizePhone(phone).slice(-3)}`
}

function describeCapturedField(key: TelegramBookingFieldKey, value: string): string {
  const trimmed = value.trim()
  switch (key) {
    case 'service_type':
      return describeService(trimmed)
    case 'date':
      return formatDateLabel(trimmed) || 'ရက်'
    case 'shift':
      return SHIFT_ACK_LABELS[trimmed] ?? 'အချိန်ဆိုင်း'
    case 'township':
      return trimmed.endsWith('မြို့နယ်') ? trimmed : `${trimmed} မြို့နယ်`
    case 'address':
      return trimmed.length <= 50 ? `လိပ်စာ ${trimmed}` : 'လိပ်စာ'
    case 'bus_stop':
      return trimmed.length <= 50 ? trimmed : 'အနီးဆုံးကားမှတ်တိုင်'
    case 'customer_name':
      return trimmed.length <= 40 ? trimmed : 'အမည်'
    case 'phone':
      return `ဖုန်း ${maskedPhone(trimmed)}`
  }
}

/**
 * Short line that echoes back what the customer just told us, e.g.
 * "ဟုတ်ကဲ့ရှင့်၊ 3 နာရီ Standard မှတ်ထားပေးပါမယ်ရှင်။" — empty when nothing new.
 */
function acknowledgeCapturedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string {
  const captured: string[] = []
  for (const key of TELEGRAM_BOOKING_FIELD_KEYS) {
    const value = after[key]
    if (typeof value !== 'string' || !value.trim()) continue
    if (before[key] === value) continue
    captured.push(describeCapturedField(key, value))
  }
  if (!captured.length) return ''
  return `ဟုတ်ကဲ့ရှင့်၊ ${captured.join('၊ ')} မှတ်ထားပေးပါမယ်ရှင်။`
}

function withPrefix(prefix: string, text: string): string {
  return prefix ? `${prefix}\n\n${text}` : text
}

function callbackKeyboard(): TelegramInlineKeyboardMarkup {
  return {
    inline_keyboard: [[
      { text: 'အတည်ပြုပါတယ်', callback_data: CONFIRM_CALLBACK },
      { text: 'ပြင်ချင်ပါတယ်', callback_data: EDIT_CALLBACK },
    ]],
  }
}

function parseCallbackData(data: unknown): 'confirm' | 'edit' | null {
  if (data === CONFIRM_CALLBACK) return 'confirm'
  if (data === EDIT_CALLBACK) return 'edit'
  return null
}

function parseTextAction(text: string): 'confirm' | 'edit' | null {
  const normalized = text.trim().toLowerCase().replace(/[.!?၊။]/g, '').replace(/\s+/g, ' ')
  const confirmPhrases = new Set([
    'အတည်ပြုပါတယ်',
    'အတည်ပြုပါသည်',
    'အတည်ပြုပါ',
    'အတည်ပြုပေးပါ',
    'ဟုတ်ပါတယ်',
    'ဟုတ်ကဲ့',
    'ဟုတ်ကဲ့ အတည်ပြုပါတယ်',
    'confirm',
    'confirm booking',
    'yes',
    'yes confirm',
    'ok',
    'okay',
  ])
  const editPhrases = new Set(['ပြင်ချင်ပါတယ်', 'ပြင်ပါမယ်', 'edit', 'edit booking'])
  if (confirmPhrases.has(normalized)) return 'confirm'
  if (editPhrases.has(normalized)) return 'edit'
  return null
}

// ── Collection ────────────────────────────────────────────────────────────────

// A slow extraction or an old confirmation must not overwrite a concurrent reset.
class SupersededProfileTurn extends Error {}

function profileChoice(requestId: string, fields: Record<string, unknown>) {
  const saved = (fields as TelegramProfile).saved_location
  if (fields.awaiting_field === 'address_choice' && saved) {
    return {
      text: `📍 ${saved.address}၊ ${saved.township}၊ ${saved.bus_stop}\nအရင်လိပ်စာပဲလား၊ လိပ်စာအသစ်လားရှင်?`,
      markup: { inline_keyboard: [[
        { text: 'အရင်လိပ်စာ', callback_data: `TG_ADDR|old|${requestId}` },
        { text: 'လိပ်စာအသစ်', callback_data: `TG_ADDR|new|${requestId}` },
      ]] },
    }
  }
  if (fields.awaiting_field === 'phone_choice' && typeof fields.saved_phone === 'string') {
    return {
      text: `ဆက်သွယ်ရမယ့် ဖုန်းနံပါတ်က အရင်နံပါတ် ${maskedPhone(fields.saved_phone)} ပဲလားရှင်၊ အသစ်လားရှင်?`,
      markup: { inline_keyboard: [[
        { text: 'အရင်နံပါတ်', callback_data: `TG_PHONE|old|${requestId}` },
        { text: 'နံပါတ်အသစ်', callback_data: `TG_PHONE|new|${requestId}` },
      ]] },
    }
  }
  return null
}

/**
 * Continue the booking from the fields collected so far: show the confirmation
 * card when everything is there, otherwise ask the next missing field (with
 * buttons where the field has fixed choices). The confirmation card is persisted
 * here; the caller persists every other outcome.
 */
interface CollectionInput {
  serviceRequest: TelegramServiceRequest
  chatId: string
  fields: Record<string, unknown>
  intent: BookingIntent | null
  /** Answer to a side question, shown before the next question. */
  prefix: string
  /** Line that echoes back what the customer just told us. */
  acknowledgement: string
}

async function advanceCollection(
  input: CollectionInput,
  deps: TelegramWebhookDependencies,
  context: Record<string, unknown>,
): Promise<CollectionResult> {
  const { serviceRequest, chatId, intent, prefix, acknowledgement } = input
  const collectedFields = input.fields
  if (typeof collectedFields.bus_stop === 'string' && collectedFields.bus_stop.trim() && !collectedFields.location_source) {
    if (privateAddress(collectedFields.bus_stop)) delete collectedFields.bus_stop
    else setLocation(collectedFields, { source: 'text_only', name: collectedFields.bus_stop })
  }
  const missingFields = getMissingTelegramBookingFields(collectedFields)

  if (missingFields.length === 0 && deps.prepareBooking) {
    delete collectedFields.awaiting_field
    try {
      const draft = await deps.prepareBooking(chatId, collectedFields)
      const fields = { ...collectedFields, ...draft.persistedFields }
      const draftUpdate = await deps.updateServiceRequest(serviceRequest.id, {
        collected_fields_json: fields,
        customer_id: draft.customerId,
        original_extracted_json: intent,
        conversation_state: 'collecting',
        ai_reply_count: (serviceRequest.ai_reply_count ?? 0) + 1,
        last_ai_reply_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, serviceRequest.ai_reply_count ?? undefined)
      if (draftUpdate.stale) throw new SupersededProfileTurn()
      if (draftUpdate.error) throw new Error(`Telegram draft update failed: ${draftUpdate.error}`)
      return { text: withPrefix(prefix, draft.confirmationText), markup: callbackKeyboard(), fields, persisted: true }
    } catch (error) {
      if (error instanceof SupersededProfileTurn) throw error
      await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_prepare_booking' })
      const message = errorMessage(error)
      const text = message.includes('No workers available')
        ? 'ဒီရက်နဲ့အချိန်မှာ ဝန်ဆောင်မှုပေးနိုင်မယ့်အဖွဲ့ မရှိသေးပါဘူးရှင်။ အခြားရက်/အချိန် ပြောပြပါနော်။'
        : 'Booking အချက်အလက် ပြည့်စုံပါပြီရှင်။ ဝန်ဆောင်မှုကို စစ်ဆေးနေပါတယ်၊ ခဏအကြာ ပြန်ကြိုးစားပေးပါနော်။'
      return { text: withPrefix(prefix, text), fields: collectedFields, persisted: false }
    }
  }

  const next = getNextMissingTelegramBookingField(collectedFields)
  if (!next) {
    return {
      text: withPrefix(prefix, 'Booking အချက်အလက် ပြည့်စုံပါပြီရှင်။ ဝန်ဆောင်မှုကို စစ်ဆေးနေပါတယ်၊ ခဏအကြာ ပြန်ကြိုးစားပေးပါနော်။'),
      fields: collectedFields,
      persisted: false,
    }
  }

  collectedFields.awaiting_field = next.label
  const newTownship = collectedFields.township && !serviceRequest.collected_fields_json?.township
  if ((newTownship || collectedFields.pin_session_id || collectedFields.awaiting_location_manual || next.key === 'address' || next.key === 'bus_stop') && !collectedFields.location_source) {
    if (collectedFields.awaiting_location_manual) {
      collectedFields.awaiting_field = 'အနီးဆုံးကားမှတ်တိုင်'
      return { text: withPrefix(prefix, MANUAL_PROMPT), fields: collectedFields, persisted: false }
    }
    if (next.key !== 'address') collectedFields.awaiting_field = 'အနီးဆုံးကားမှတ်တိုင်'
    const prompt = await prepareLocationPrompt(collectedFields, deps.featuredStops)
    const address = next.key === 'address' ? ' လိပ်စာလေးလည်း ရိုက်ပို့နိုင်ပါတယ်ရှင်။' : ''
    return { text: withPrefix(prefix, `${acknowledgement}\n${prompt.text}${address}`.trim()),
      markup: telegramLocationKeyboard(prompt.stops, prompt.sessionId), fields: collectedFields, persisted: false }
  }
  if (next.key === 'township' && collectedFields.saved_location) collectedFields.awaiting_field = 'address_choice'
  if (next.key === 'phone' && collectedFields.saved_phone) collectedFields.awaiting_field = 'phone_choice'
  const choice = profileChoice(serviceRequest.id, collectedFields)
  if (choice) {
    return {
      text: withPrefix(prefix, [acknowledgement, choice.text].filter(Boolean).join('\n')),
      markup: choice.markup,
      fields: collectedFields, persisted: false,
    }
  }
  const question = questionForMissingField(next.key)
  const lead = [acknowledgement, question].filter(Boolean).join(' ')
  return { text: withPrefix(prefix, lead), markup: keyboardForField(next.key), fields: collectedFields, persisted: false }
}

async function persistCollectedFields(
  serviceRequest: TelegramServiceRequest,
  fields: Record<string, unknown>,
  intent: BookingIntent | null,
  deps: TelegramWebhookDependencies,
  context: Record<string, unknown>,
): Promise<void> {
  const requestUpdate = await deps.updateServiceRequest(serviceRequest.id, {
    collected_fields_json: fields,
    original_extracted_json: intent,
    conversation_state: 'collecting',
    ai_reply_count: (serviceRequest.ai_reply_count ?? 0) + 1,
    last_ai_reply_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, serviceRequest.ai_reply_count ?? undefined)
  if (requestUpdate.stale) throw new SupersededProfileTurn()
  if (requestUpdate.error) {
    if (serviceRequest.ai_reply_count != null || fields.pin_session_id) throw new Error(requestUpdate.error)
    await safeLogError(deps, requestUpdate.error, { ...context, stage: 'update_service_request' })
  }
}

/** AI answer to a side question; a canned answer when the AI is unavailable. */
async function answerSideQuestion(
  deps: TelegramWebhookDependencies,
  history: ChatMessage[],
  messageText: string,
  context: Record<string, unknown>,
): Promise<string> {
  try {
    return await deps.generateReply(history, messageText)
  } catch (error) {
    await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_side_question_reply' })
    return deterministicAnswerFor(messageText)
  }
}

async function loadHistory(
  deps: TelegramWebhookDependencies,
  chatId: string,
  context: Record<string, unknown>,
  since?: string,
): Promise<ChatMessage[]> {
  try {
    return draftHistory(await deps.loadConversationHistory(chatId, since))
  } catch (error) {
    // History is only context for the AI — the deterministic path does not need it.
    await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_load_history' })
    return []
  }
}

/** "typing…" before the reply. Never blocks or fails the reply. */
async function showTyping(
  deps: TelegramWebhookDependencies,
  chatId: string,
  context: Record<string, unknown>,
): Promise<void> {
  if (!deps.sendChatAction) return
  try {
    await deps.sendChatAction(chatId)
  } catch (error) {
    await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_typing_indicator' })
  }
}

// ── Callbacks ─────────────────────────────────────────────────────────────────

async function answerCallback(
  deps: TelegramWebhookDependencies,
  callbackId: string | undefined,
  text: string,
  context: Record<string, unknown>,
): Promise<void> {
  if (!callbackId || !deps.answerCallbackQuery) return
  try {
    await deps.answerCallbackQuery(callbackId, text)
  } catch (error) {
    await safeLogError(deps, errorMessage(error), {
      ...context,
      stage: 'telegram_answer_callback',
    })
  }
}

/**
 * Service / shift / date buttons. `parsed` has already passed the payload
 * whitelist; the tapping user and the request state are checked here.
 */
async function prefillProfile(request: TelegramServiceRequest, chatId: string, deps: TelegramWebhookDependencies, welcome = false) {
  if (!deps.loadProfile || !/^\d+$/.test(chatId) || isActiveBookingRequest(request) || isFinalizedRequest(request)) return ''
  try {
    const profile = await deps.loadProfile(chatId)
    if (!profile) return ''
    // Keep the reset draft empty until the user starts a new booking.
    if (!welcome) request.collected_fields_json = { ...profile, ...request.collected_fields_json }
    return profile.customer_name && (welcome || !request.ai_reply_count) ? `မင်္ဂလာပါရှင် ${profile.customer_name}၊ ပြန်တွေ့ရတာ ဝမ်းသာပါတယ်ရှင်။` : ''
  } catch {
    await safeLogError(deps, 'Profile lookup failed', { stage: 'telegram_profile' })
    return ''
  }
}

async function handleFieldCallback(
  callback: NonNullable<TelegramUpdate['callback_query']>,
  chatId: string,
  serviceRequest: TelegramServiceRequest,
  deps: TelegramWebhookDependencies,
  parsed: TelegramFieldCallback,
  context: Record<string, unknown>,
): Promise<CallbackResult> {
  const callbackUserId = callback.from?.id
  if (callbackUserId !== undefined && String(callbackUserId) !== chatId) {
    await answerCallback(deps, callback.id, 'ဒီ booking ကို ပြင်ခွင့် မရှိပါ', { ...context, callback_user_id: String(callbackUserId) })
    return { text: 'ဒီ button ကို အသုံးပြုခွင့် မရှိပါရှင်' }
  }

  if (serviceRequest.conversation_state === 'confirming') {
    await answerCallback(deps, callback.id, 'Booking ကို လုပ်ဆောင်နေပါတယ်', context)
    return { text: 'Booking အတည်ပြုခြင်းကို လုပ်ဆောင်နေပါတယ်ရှင်' }
  }

  const value = parsed.field === 'date' ? resolveDateToken(parsed.value) : parsed.value
  if (!value) {
    await answerCallback(deps, callback.id, 'မမှန်ကန်တော့ပါ', context)
    return { text: 'ဒီ button က မမှန်ကန်တော့ပါဘူးရှင်' }
  }

  let request = serviceRequest
  if (isFinalizedRequest(request)) {
    // The previous booking is done — a button tap starts a fresh request, like a new message.
    const fresh = await deps.createServiceRequest(chatId)
    if (!fresh?.id) {
      await answerCallback(deps, callback.id, 'ခဏစောင့်ပေးပါနော်', context)
      return { text: FALLBACK_REPLY }
    }
    request = fresh
  }

  await answerCallback(deps, callback.id, 'မှတ်ထားပေးပါပြီရှင်', context)

  const greeting = await prefillProfile(request, chatId, deps)
  const before = { ...(request.collected_fields_json ?? {}) }
  const collectedFields: Record<string, unknown> = { ...before, [parsed.field]: value }
  const result = await advanceCollection(
    {
      serviceRequest: request,
      chatId,
      fields: collectedFields,
      intent: null,
      prefix: greeting,
      acknowledgement: acknowledgeCapturedFields(before, collectedFields),
    },
    deps,
    context,
  )
  if (!result.persisted) {
    await persistCollectedFields(request, result.fields, null, deps, context)
  }
  return { text: result.text, markup: result.markup }
}

async function handleTelegramCallback(
  callback: NonNullable<TelegramUpdate['callback_query']>,
  chatId: string,
  serviceRequest: TelegramServiceRequest,
  deps: TelegramWebhookDependencies,
  selected?: 'old' | 'new',
): Promise<CallbackResult> {
  const callbackUserId = callback.from?.id
  if (callbackUserId !== undefined && String(callbackUserId) !== chatId) {
    await answerCallback(deps, callback.id, 'ဒီ booking ကို အတည်ပြုခွင့် မရှိပါ', { chat_id: chatId, callback_user_id: String(callbackUserId) })
    return { text: 'ဒီ button ကို အသုံးပြုခွင့် မရှိပါရှင်' }
  }

  if (callback.data?.startsWith('TG_PAY|') && deps.choosePayment) {
    await answerCallback(deps, callback.id, 'စစ်ဆေးပေးနေပါတယ်ရှင်', { chat_id: chatId })
    return deps.choosePayment(chatId, callback.data)
  }

  if (callback.data === RESUME || callback.data === RESTART || callback.data === EDIT_LOCATION) {
    await answerCallback(deps, callback.id, 'ဟုတ်ကဲ့ရှင်။', { chat_id: chatId })
    if (!isActiveBookingRequest(serviceRequest)) return { text: STALE_CHOICE }
    if (callback.data === RESTART) {
      await resetDraft(serviceRequest, deps)
      return { text: telegramWelcomeMessage(), markup: serviceKeyboard() }
    }
    const fields = { ...serviceRequest.collected_fields_json }
    if (callback.data === EDIT_LOCATION) {
      if (getMissingTelegramBookingFields(fields).length) return { text: STALE_CHOICE }
      clearLocation(fields)
    }
    return continueTelegramLocation(serviceRequest, chatId, fields, deps, '')
  }

  if (callback.data?.startsWith('BUSSTOP:')) {
    await answerCallback(deps, callback.id, 'စစ်ဆေးပေးနေပါတယ်ရှင်', { chat_id: chatId })
    const fields = { ...serviceRequest.collected_fields_json }
    if (serviceRequest.conversation_state !== 'collecting' || isFinalizedRequest(serviceRequest) ||
        !fields.pin_session_id || !fields.township || fields.location_source) return { text: STALE_CHOICE }
    const action = callback.data.slice('BUSSTOP:'.length)
    if (action === 'MANUAL') {
      clearLocation(fields)
      fields.awaiting_location_manual = true
    } else {
      const { branch, township } = bookingArea(fields)
      const stop = await deps.findStop?.(action, branch, township)
      if (!stop?.is_active || stop?.township !== township || stop?.branch !== branch) return { text: STALE_CHOICE }
      setLocation(fields, { source: 'bus_stop', stop })
    }
    const next = await continueTelegramLocation(serviceRequest, chatId, fields, deps)
    return { ...next, removeLocationKeyboard: true }
  }

  if (selected) {
    const fields = { ...serviceRequest.collected_fields_json }
    await answerCallback(deps, callback.id, 'မှတ်ထားပေးပါပြီရှင်', { chat_id: chatId })
    if (fields.awaiting_field === 'address_choice') {
      if (selected === 'old') {
        Object.assign(fields, fields.saved_location)
      } else {
        delete fields.township
        delete fields.address
        clearLocation(fields)
        if (fields.phone) fields.saved_phone = fields.phone
        delete fields.phone
      }
      delete fields.saved_location
    } else {
      if (selected === 'old') fields.phone = fields.saved_phone
      else delete fields.phone
      delete fields.saved_phone
    }
    const context = { chat_id: chatId }
    const result = await advanceCollection({
      serviceRequest, chatId, fields, intent: null, prefix: '', acknowledgement: '',
    }, deps, context)
    if (!result.persisted) await persistCollectedFields(serviceRequest, result.fields, null, deps, context)
    return { text: result.text, markup: result.markup }
  }
  const action = parseCallbackData(callback.data)
  if (!action) {
    await answerCallback(deps, callback.id, 'မမှန်ကန်တော့ပါ', { chat_id: chatId, callback_data: callback.data })
    return { text: 'ဒီ button က မမှန်ကန်တော့ပါဘူးရှင်' }
  }

  const fields = serviceRequest.collected_fields_json ?? {}
  if (serviceRequest.booking_id) {
    await answerCallback(deps, callback.id, 'Booking ရှိပြီးသားဖြစ်ပါတယ်', { chat_id: chatId, booking_id: serviceRequest.booking_id })
    return {
      text: `Booking ရှိပြီးသားဖြစ်ပါတယ်ရှင်။ Booking ID: ${serviceRequest.booking_id}`,
      relatedBookingId: serviceRequest.booking_id,
      requestFinalized: true,
    }
  }

  if (serviceRequest.conversation_state === 'confirming') {
    await answerCallback(deps, callback.id, 'Booking ကို လုပ်ဆောင်နေပါတယ်', { chat_id: chatId })
    return { text: 'Booking အတည်ပြုခြင်းကို လုပ်ဆောင်နေပါတယ်ရှင်' }
  }

  const missingFields = getMissingTelegramBookingFields(fields)
  if (missingFields.length > 0) {
    await answerCallback(deps, callback.id, 'အချက်အလက် မပြည့်စုံသေးပါ', { chat_id: chatId, missing_fields: missingFields })
    return { text: `${missingFields.join('၊ ')} ပြောပြပေးပါရှင်` }
  }

  if (action === 'edit') {
    await answerCallback(deps, callback.id, 'ပြင်ဆင်နိုင်ပါတယ်', { chat_id: chatId })
    return {
      text: 'ဘာကို ပြင်ချင်ပါသလဲရှင်။ ပြင်ချင်တဲ့ အချက်အလက်လေး ရိုက်ပို့ပေးပါနော်။',
      markup: { inline_keyboard: [[{ text: '📍 ကားမှတ်တိုင် / မြေပုံပြင်မည်', callback_data: EDIT_LOCATION }]] },
    }
  }

  if (!deps.prepareBooking || !deps.createBooking) {
    throw new Error('Telegram booking dependencies are not configured')
  }

  const claimed = await deps.claimBookingConfirmation(serviceRequest.id, serviceRequest.ai_reply_count ?? undefined)
  if (!claimed) {
    const latest = await deps.findServiceRequest(chatId, true)
    if (latest?.booking_id) {
      await answerCallback(deps, callback.id, 'Booking ရှိပြီးသားဖြစ်ပါတယ်', { chat_id: chatId, booking_id: latest.booking_id })
      return {
        text: `Booking ရှိပြီးသားဖြစ်ပါတယ်ရှင်။ Booking ID: ${latest.booking_id}`,
        relatedBookingId: latest.booking_id,
        requestFinalized: true,
      }
    }
    await answerCallback(deps, callback.id, 'Booking ကို လုပ်ဆောင်နေပါတယ်', { chat_id: chatId })
    return { text: 'Booking အတည်ပြုခြင်းကို လုပ်ဆောင်နေပါတယ်ရှင်' }
  }

  let draft: TelegramBookingDraft
  let booking: Booking
  try {
    draft = await deps.prepareBooking(chatId, fields)
    booking = await deps.createBooking(draft.customerId, draft)
  } catch (error) {
    await deps.updateServiceRequest(serviceRequest.id, { conversation_state: 'collecting', updated_at: new Date().toISOString() })
    throw error
  }
  const requestUpdate = await deps.updateServiceRequest(serviceRequest.id, {
    collected_fields_json: draft.persistedFields,
    customer_id: draft.customerId,
    booking_id: booking.id,
    conversation_state: 'completed',
    status: 'completed',
    updated_at: new Date().toISOString(),
  })
  if (requestUpdate.error) {
    throw new Error(`Telegram booking state update failed: ${requestUpdate.error}`)
  }

  await answerCallback(deps, callback.id, 'Booking အတည်ပြုပြီးပါပြီ', { chat_id: chatId, booking_id: booking.id })
  try {
    await deps.saveProfile?.(chatId, draft.customerId, draft.persistedFields)
  } catch {
    // The booking is already durable. Never release the claim and create it again.
    await safeLogError(deps, 'Customer profile sync failed', { booking_id: booking?.id, stage: 'telegram_profile_save' })
  }
  const lines = [`Booking #${booking?.booking_number} မှတ်သားပြီးပါပြီရှင် ✅`]
  const needsPayment = needsTelegramPayment(draft.pendingPayload)
  if (needsPayment) lines.push('ငွေပေးချေနည်း ရွေးပေးပါရှင်။')
  return {
    text: lines.join('\n'),
    markup: needsPayment ? await paymentKeyboardFromDb(booking.id) : undefined,
    relatedBookingId: booking.id,
    requestFinalized: true,
  }
}

export async function continueTelegramLocation(serviceRequest: TelegramServiceRequest, chatId: string,
  fields: Record<string, unknown>, deps: TelegramWebhookDependencies, prefix = fields.location_source ? LOCATION_ACK : '') {
  const context = { chat_id: chatId }
  const result = await advanceCollection({ serviceRequest, chatId, fields, intent: null,
    prefix, acknowledgement: '' }, deps, context)
  if (!result.persisted) await persistCollectedFields(serviceRequest, result.fields, null, deps, context)
  return { text: result.text, markup: result.markup }
}

// Telegram permits one markup per message. Keep inline actions on the main reply,
// even when a client cannot display the optional native location keyboard.
export async function sendLocationReply(deps: TelegramWebhookDependencies, chatId: string, text: string,
  markup: TelegramInlineKeyboardMarkup | undefined, removeKeyboard: boolean, privateChat = true) {
  const picker = markup?.inline_keyboard.some(row => row.some(button => button.callback_data === 'BUSSTOP:MANUAL'))
  const remove = privateChat && removeKeyboard && !picker
  if (privateChat && (picker || (remove && markup))) {
    const keyboard: TelegramReplyMarkup = picker ? {
      keyboard: [[{ text: '📍 လက်ရှိတည်နေရာ ပို့မည်', request_location: true }]],
      resize_keyboard: true, one_time_keyboard: true,
    } : { remove_keyboard: true }
    const notice = picker ? 'ဝန်ဆောင်မှုယူမယ့်နေရာမှာ ရှိနေရင် အောက်က ခလုတ်နဲ့ လက်ရှိတည်နေရာလေး ပို့နိုင်ပါတယ်ရှင်။'
      : text.startsWith(LOCATION_ACK) ? LOCATION_ACK : 'အောက်က ခလုတ်တွေထဲက ရွေးပေးပါရှင်။'
    try {
      await deps.sendReply(chatId, notice, keyboard)
      if (!picker && text.startsWith(LOCATION_ACK)) text = text.slice(LOCATION_ACK.length).trimStart() || LOCATION_ACK
    } catch {
      await safeLogError(deps, 'Could not update location keyboard', { stage: 'location_keyboard', chat_id: chatId })
    }
  }
  await deps.sendReply(chatId, text, markup ?? (remove ? { remove_keyboard: true } : undefined))
}

// ── Update processing ─────────────────────────────────────────────────────────

export async function processTelegramUpdate(
  update: TelegramUpdate,
  deps: TelegramWebhookDependencies
): Promise<TelegramWebhookResult> {
  const message = update.message
  const callback = update.callback_query
  const isCallback = Boolean(callback)
  // A photo/sticker/voice note still deserves a reply — the customer is never left on read.
  const isNonText = !callback && Boolean(message) && typeof message?.text !== 'string'
  if (!callback && !message) {
    return { status: 200, body: { status: 'skipped_non_text' } }
  }

  if (typeof update.update_id !== 'number' || !Number.isInteger(update.update_id)) {
    return { status: 400, body: { status: 'invalid_update' } }
  }

  const chatIdValue = callback?.message?.chat?.id ?? message?.chat?.id
  if (chatIdValue === undefined || chatIdValue === null) {
    return { status: 400, body: { status: 'invalid_update' } }
  }

  const chatId = String(chatIdValue)
  const inboundText = callback?.data ?? message?.text ?? (message?.location ? '[location]' : '')
  const externalId = externalMessageId(update.update_id)
  const startedAt = performance.now()
  const context = { update_id: update.update_id, chat_id: chatId }

  if (await deps.findExternalMessage(externalId)) {
    return {
      status: 200,
      body: { status: 'duplicate', response_time_ms: Math.round(performance.now() - startedAt) },
    }
  }

  const insertResult = await deps.insertExternalMessage({
    channel: TELEGRAM_CHANNEL,
    external_message_id: externalId,
    sender_handle: chatId,
    text_body: inboundText,
    received_at: message?.date
      ? new Date(message.date * 1000).toISOString()
      : new Date().toISOString(),
    direction: 'inbound',
    message_type: isCallback ? 'callback_query' : 'text',
  })
  if (insertResult.duplicate) {
    return {
      status: 200,
      body: { status: 'duplicate', response_time_ms: Math.round(performance.now() - startedAt) },
    }
  }
  if (insertResult.error) {
    await safeLogError(deps, insertResult.error, { stage: 'insert_external_message', update_id: update.update_id })
    return { status: 500, body: { status: 'error' } }
  }

  const inboundLogResult = await deps.logMessage({
    channel: TELEGRAM_CHANNEL,
    direction: 'inbound',
    sender_id: chatId,
    recipient_id: 'bot',
    message_text: inboundText,
    message_type: isCallback ? 'quick_reply' : 'text',
    related_booking_id: null,
  })
  if (inboundLogResult.error) {
    await safeLogError(deps, inboundLogResult.error, { stage: 'log_inbound', update_id: update.update_id })
    return { status: 500, body: { status: 'error' } }
  }

  if (callback?.data?.startsWith(QUICK_RATE_PREFIX)) {
    let reply = 'ဒီ button က မမှန်ကန်တော့ပါဘူးရှင်။'
    try {
      const parsed = parseQuickRatePayload(callback.data)
      if (parsed && callback.from?.id != null && String(callback.from.id) === chatId) {
        reply = buildQuickRateReplyText(await recordQuickFeedback({ ...parsed, channel: 'telegram', senderId: chatId }))
      }
    } catch (error) {
      await safeLogError(deps, errorMessage(error), { ...context, stage: 'quick_feedback' })
      reply = FALLBACK_REPLY
    }
    await answerCallback(deps, callback.id, 'ကျေးဇူးတင်ပါတယ်ရှင်', context)
    await deps.sendReply(chatId, reply)
    const logged = await deps.logMessage({ channel: TELEGRAM_CHANNEL, direction: 'outbound', sender_id: 'bot', recipient_id: chatId, message_text: reply, message_type: 'text', related_booking_id: null })
    if (logged.error) await safeLogError(deps, logged.error, { ...context, stage: 'log_outbound' })
    return { status: 200, body: { status: 'ok' } }
  }

  const serviceRequest =
    (await deps.findServiceRequest(chatId, isCallback)) ?? (await deps.createServiceRequest(chatId))
  if (!serviceRequest?.id) {
    await safeLogError(deps, 'Failed to find or create Telegram service request', {
      stage: 'service_request',
      update_id: update.update_id,
      chat_id: chatId,
    })
    return { status: 500, body: { status: 'error' } }
  }

  if (serviceRequest.is_bot_paused) return { status: 200, body: { status: 'paused' } }

  const start = isStartCommand(message?.text ?? '')
  const hadLocationPicker = Boolean(serviceRequest.collected_fields_json?.pin_session_id || serviceRequest.collected_fields_json?.awaiting_location_manual)
  const privateChat = (callback?.message?.chat?.type ?? message?.chat?.type ?? 'private') === 'private' && !chatId.startsWith('-')
  let removeLocationKeyboard = Boolean(message?.location)
  const active = isActiveBookingRequest(serviceRequest)
  const expired = active && expiredDraft(serviceRequest.updated_at) && (!isNonText || !!message?.location) &&
    !callback?.data?.startsWith('TG_PAY|') && (!callback || String(callback.from?.id) === chatId)
  const chatter = isChatter(message?.text ?? '')
  const question = looksLikeQuestion(message?.text ?? '') || isBookingFAQ(message?.text ?? '')
  // Only the current buttons may select a saved address or phone number.
  const pendingChoice = active && !expired
    ? profileChoice(serviceRequest.id, serviceRequest.collected_fields_json ?? {})
    : null
  const choice = callback?.data?.match(/^TG_(ADDR|PHONE)\|(old|new)\|(.+)$/)
  const selected = choice && pendingChoice?.markup.inline_keyboard[0].some(b => b.callback_data === callback?.data)
    ? choice[2] as 'old' | 'new' : undefined
  const waiting = pendingChoice && !selected && !isNonText && !callback?.data?.startsWith('TG_PAY|') &&
    callback?.data !== RESUME && callback?.data !== RESTART && !start && !chatter && !question
  if ((choice && !selected && !expired) || waiting) {
    if (callback) await answerCallback(deps, callback.id, 'လက်ရှိမေးခွန်းကို ရွေးပေးပါရှင်', context)
    return { status: 200, body: { status: 'ok' } }
  }

  await showTyping(deps, chatId, context)

  let reply = FALLBACK_REPLY
  let replyMarkup: TelegramInlineKeyboardMarkup | undefined
  let relatedBookingId: string | null = null

  try {
    if (expired || (start && !isFinalizedRequest(serviceRequest) && serviceRequest.conversation_state !== 'confirming')) {
      await resetDraft(serviceRequest, deps)
    }
    if (expired && callback && parseFieldCallback(callback.data)?.field !== 'service_type') {
      await answerCallback(deps, callback.id, 'ဝန်ဆောင်မှု ရွေးပေးပါရှင်။', context)
      reply = telegramWelcomeMessage()
      replyMarkup = serviceKeyboard()
    } else if (callback) {
      const fieldCallback = parseFieldCallback(callback.data)
      const callbackResult = fieldCallback
        ? await handleFieldCallback(callback, chatId, serviceRequest, deps, fieldCallback, context)
        : await handleTelegramCallback(callback, chatId, serviceRequest, deps, selected)
      reply = callbackResult.text
      replyMarkup = callbackResult.markup
      removeLocationKeyboard = Boolean(callbackResult.removeLocationKeyboard)
      relatedBookingId = callbackResult.relatedBookingId ?? null
    } else {
      const messageText = message?.text ?? ''
      const textAction = parseTextAction(messageText)
      const inBookingFlow = isActiveBookingRequest(serviceRequest)
      const greeting = !isNonText && !textAction ? await prefillProfile(serviceRequest, chatId, deps, start) : ''
      const fields = serviceRequest.collected_fields_json ?? {}
      const complete = inBookingFlow && !getMissingTelegramBookingFields(fields).length
      if (message?.location) {
        const { latitude: lat, longitude: lng } = message.location
        const fields = { ...serviceRequest.collected_fields_json }
        if (!validMyanmarCoordinates(lat, lng)) {
          reply = 'မြန်မာနိုင်ငံအတွင်းက ဝန်ဆောင်မှုယူမယ့်နေရာလေး ပြန်ပို့ပေးပါရှင်။'
        } else if (pendingChoice || serviceRequest.conversation_state !== 'collecting' || isFinalizedRequest(serviceRequest) ||
          (message.from?.id != null && String(message.from.id) !== chatId)) {
          reply = pendingChoice?.text ?? 'Booking အတွက် ဝန်ဆောင်မှုကို အရင်ရွေးပေးပါရှင်။'
          replyMarkup = pendingChoice?.markup ?? serviceKeyboard()
        } else {
          setLocation(fields, { source: 'pin_drop', lat, lng })
          const result = await continueTelegramLocation(serviceRequest, chatId, fields, deps)
          reply = result.text
          replyMarkup = result.markup
        }
      } else if (isNonText) {
        const slip = message && (message.photo?.length || message.document)
          ? await deps.receiveSlip?.(chatId, message)
          : null
        reply = slip?.text ?? NON_TEXT_REPLY
        replyMarkup = slip ? slip.markup : serviceKeyboard()
        relatedBookingId = slip?.relatedBookingId ?? null
      } else if (serviceRequest.conversation_state === 'confirming') {
        reply = 'Booking အတည်ပြုခြင်းကို လုပ်ဆောင်နေပါတယ်ရှင်။'
      } else if (start || (expired && chatter)) {
        reply = telegramWelcomeMessage()
        replyMarkup = serviceKeyboard()
      } else if (complete && wantsLocationEdit(messageText)) {
        const edited = { ...fields }
        clearLocation(edited)
        const result = await continueTelegramLocation(serviceRequest, chatId, edited, deps)
        reply = result.text
        replyMarkup = result.markup
      } else if (inBookingFlow && (chatter || (question && (pendingChoice || complete || fields.awaiting_location_manual)))) {
        const answer = chatter ? undefined : await answerSideQuestion(deps,
          await loadHistory(deps, chatId, context, serviceRequest.created_at), messageText, context)
        reply = recoveryText(fields, answer)
        replyMarkup = recoveryKeyboard()
      } else if (fields.awaiting_location_manual && messageText.trim() && !question) {
        const fields = { ...serviceRequest.collected_fields_json }
        if (!privateAddress(messageText)) setLocation(fields, { source: 'text_only', name: messageText })
        const result = await continueTelegramLocation(serviceRequest, chatId, fields, deps)
        reply = result.text
        replyMarkup = result.markup
        removeLocationKeyboard = true
      } else if (textAction) {
        const callbackResult = await handleTelegramCallback({
          id: undefined,
          data: textAction === 'confirm' ? CONFIRM_CALLBACK : EDIT_CALLBACK,
          from: { id: chatId },
          message: { chat: { id: chatId } },
        }, chatId, serviceRequest, deps)
        reply = callbackResult.text
        replyMarkup = callbackResult.markup
        relatedBookingId = callbackResult.relatedBookingId ?? null
      } else {
        const currentFields = { ...(serviceRequest.collected_fields_json ?? {}) }
        const awaitingKey = telegramBookingFieldKeyForLabel(currentFields.awaiting_field)
        // A saved address in the previous prompt must not fill the new address.
        const typedPhone = awaitingKey === 'phone' && !question && /[0-9၀-၉]/.test(messageText)
        const messages = typedPhone || expired ? [] : await loadHistory(deps, chatId, context, serviceRequest.created_at)
        const newAddress = messages.findLastIndex(m => m.role === 'user' && m.content === `TG_ADDR|new|${serviceRequest.id}`)
        const history = messages.slice(newAddress + 1)
        const currentMissingFields = getMissingTelegramBookingFields(currentFields)
        const needsIntent = !(inBookingFlow && currentMissingFields.length === 0) ||
          /^(?:အမည်|နာမည်|ဖုန်း|name|phone|09|၀၉)/i.test(messageText.trim())

        let intent: BookingIntent | null = null
        let aiDown = false
        if (needsIntent && !typedPhone) {
          try {
            intent = await deps.extractIntent(history, messageText)
          } catch (error) {
            aiDown = true
            await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_extract_intent' })
          }
        }
        let chatReplied = false
        if (!inBookingFlow && !aiDown && !isBookingIntent(intent)) {
          try {
            reply = await deps.generateReply(history, messageText)
            chatReplied = true
          } catch (error) {
            aiDown = true
            await safeLogError(deps, errorMessage(error), { ...context, stage: 'telegram_chat_reply' })
          }
        }

        const awaitingDate = (awaitingKey ?? getNextMissingTelegramBookingField(currentFields)?.key) === 'date'
        const questionDate = question && awaitingDate ? matchTypedDate(messageText) : undefined
        if (inBookingFlow && questionDate === undefined && (question || isSideQuestionIntent(intent))) {
          const answer = aiDown ? deterministicAnswerFor(messageText) : await answerSideQuestion(deps, history, messageText, context)
          reply = recoveryText(currentFields, answer)
          replyMarkup = recoveryKeyboard()
        } else if (!chatReplied) {
          const isQuestion = question
          const useKeywords = needsIntent && (aiDown || intent === null)
          let collectedFields: Record<string, unknown>
          let answerPrefix = ''

          if (typedPhone) {
            collectedFields = { ...currentFields }
            applyContactHeuristics(collectedFields, messageText, awaitingKey)
          } else if (questionDate !== undefined) {
            // Only the explicit date answers the prompt. Ignore AI guesses, including on invalid dates.
            collectedFields = { ...currentFields }
            if (questionDate) collectedFields.date = questionDate
          } else if (useKeywords) {
            collectedFields = { ...currentFields, ...extractKeywordFields(messageText, { awaiting: awaitingKey }) }
            if (isQuestion) {
              answerPrefix = deterministicAnswerFor(messageText)
            } else {
              applyContactHeuristics(collectedFields, messageText, awaitingKey)
            }
          } else {
            collectedFields = mergeIntentFields(currentFields, intent, messageText)
            if (isSideQuestionIntent(intent)) {
              answerPrefix = await answerSideQuestion(deps, history, messageText, context)
            }
          }

          if (currentFields.township && bookingArea(currentFields).township !== bookingArea(collectedFields).township) {
            clearLocation(collectedFields)
            if (!intent?.address) delete collectedFields.address
            if (intent?.bus_stop) collectedFields.bus_stop = intent.bus_stop
          } else if (currentFields.location_source) {
            collectedFields.bus_stop = currentFields.bus_stop
          } else if (currentFields.pin_session_id && !isQuestion && !answerPrefix && useKeywords && awaitingKey === 'address' &&
              !collectedFields.bus_stop && !privateAddress(messageText) && !/လမ်း|ရပ်ကွက်|\bstreet\b|\broad\b|\blane\b/i.test(messageText)) {
            // With no AI, distinguish a plain landmark from an address-first reply.
            delete collectedFields.address
            collectedFields.bus_stop = messageText.trim()
          } else if (currentFields.pin_session_id && !isQuestion && !answerPrefix && !collectedFields.bus_stop &&
            (awaitingKey === 'bus_stop' || (!collectedFields.address && awaitingKey === 'address'))) {
            collectedFields.bus_stop = messageText.trim()
          }
          // History may include the previous address and phone. Neither is a selection.
          if (currentFields.saved_location) {
            delete collectedFields.township
            delete collectedFields.address
            delete collectedFields.bus_stop
          }
          if (currentFields.saved_phone) delete collectedFields.phone

          let acknowledgement = acknowledgeCapturedFields(currentFields, collectedFields)
          if (questionDate) acknowledgement += ' ' + AVAILABILITY_LINE

          if (useKeywords && !answerPrefix && !inBookingFlow && !acknowledgement && !looksLikeBookingRequest(messageText)) {
            // AI down, new conversation, nothing that looks like a booking: say so
            // plainly, then offer the service buttons instead of only asking a question.
            answerPrefix = AI_UNAVAILABLE_LINE
          }

          const result = await advanceCollection(
            { serviceRequest, chatId, fields: collectedFields, intent, prefix: answerPrefix, acknowledgement },
            deps,
            context,
          )
          reply = result.text
          replyMarkup = result.markup
          if (!result.persisted) {
            await persistCollectedFields(serviceRequest, result.fields, intent, deps, context)
          }
          if (hadLocationPicker && result.fields.location_source) removeLocationKeyboard = true
        }
      }
      if (greeting) reply = withPrefix(greeting, reply.replace(/^မင်္ဂလာပါရှင်!?\s*/, ''))
    }
  } catch (error) {
    if (error instanceof SupersededProfileTurn) return { status: 200, body: { status: 'ok' } }
    // Anything unexpected: log it and still answer the customer.
    await safeLogError(deps, errorMessage(error), { stage: 'process_update', update_id: update.update_id, chat_id: chatId })
    reply = FALLBACK_REPLY
    replyMarkup = undefined
    relatedBookingId = null
  }

  try {
    await sendLocationReply(deps, chatId, reply, replyMarkup, removeLocationKeyboard, privateChat)
  } catch (error) {
    await safeLogError(deps, errorMessage(error), {
      stage: 'telegram_send_message',
      update_id: update.update_id,
      chat_id: chatId,
    })
    return { status: 200, body: { status: 'send_failed' } }
  }

  const outboundLogResult = await deps.logMessage({
    channel: TELEGRAM_CHANNEL,
    direction: 'outbound',
    sender_id: 'bot',
    recipient_id: chatId,
    message_text: reply,
    message_type: replyMarkup ? 'quick_reply' : 'text',
    related_booking_id: relatedBookingId,
  })
  if (outboundLogResult.error) {
    await safeLogError(deps, outboundLogResult.error, { stage: 'log_outbound', update_id: update.update_id })
  }

  return {
    status: 200,
    body: { status: 'ok', response_time_ms: Math.round(performance.now() - startedAt) },
  }
}

export function createSupabaseDependencies(): TelegramWebhookDependencies {
  return {
    async findExternalMessage(externalMessageId) {
      const { data, error } = await supabaseAdmin
        .from('external_messages')
        .select('id')
        .eq('channel', TELEGRAM_CHANNEL)
        .eq('external_message_id', externalMessageId)
        .maybeSingle()
      if (error) throw new Error(`Telegram dedup lookup failed: ${error.message}`)
      return Boolean(data?.id)
    },
    async insertExternalMessage(message) {
      const { error } = await supabaseAdmin.from('external_messages').insert(message)
      if (!error) return {}
      if (error.code === '23505') return { duplicate: true }
      return { error: `Telegram external message insert failed: ${error.message}` }
    },
    async logMessage(entry) {
      const { error } = await supabaseAdmin.from('message_log').insert(entry)
      return error ? { error: error.message } : {}
    },
    async findServiceRequest(chatId, includeClosed = false) {
      let query = supabaseAdmin
        .from('service_requests')
        .select('id, created_at, updated_at, ai_reply_count, conversation_state, status, customer_id, booking_id, collected_fields_json, is_bot_paused')
        .eq('source_channel', TELEGRAM_CHANNEL)
        .eq('reply_channel_user_id', chatId)
      if (!includeClosed) {
        query = query.not('conversation_state', 'in', '(completed,cancelled,handed_off,closed)')
      }
      const { data, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (error) throw new Error(`Telegram service request lookup failed: ${error.message}`)
      return data as TelegramServiceRequest | null
    },
    async createServiceRequest(chatId) {
      const { data, error } = await supabaseAdmin
        .from('service_requests')
        .insert({
          source: TELEGRAM_CHANNEL,
          source_channel: TELEGRAM_CHANNEL,
          reply_channel: TELEGRAM_CHANNEL,
          reply_channel_user_id: chatId,
          status: 'new',
          conversation_state: 'new',
          collected_fields_json: {},
          ai_reply_count: 0,
          is_bot_paused: false,
          reply_window_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        })
        .select('id, created_at, ai_reply_count, conversation_state, status, customer_id, booking_id, collected_fields_json')
        .single()
      if (error) return null
      return data as TelegramServiceRequest
    },
    async loadConversationHistory(chatId, since) {
      const query = supabaseAdmin
        .from('message_log')
        .select('direction, message_text')
        .or(`sender_id.eq.${chatId},recipient_id.eq.${chatId}`)
        .eq('channel', TELEGRAM_CHANNEL)
        .order('created_at', { ascending: false })
        .limit(HISTORY_WINDOW)
      query.gte('created_at', historyStart(since))
      const { data, error } = await query
      if (error) throw new Error(`Telegram history lookup failed: ${error.message}`)
      return (data ?? [])
        .reverse()
        .filter((row) => row.message_text)
        .map((row) => ({
          role: row.direction === 'inbound' ? 'user' : 'assistant',
          content: row.message_text as string,
        }))
    },
    async updateServiceRequest(id, updates, expectedReplyCount) {
      const query = supabaseAdmin.from('service_requests').update(updates).eq('id', id)
      if (expectedReplyCount !== undefined) {
        const { data, error } = await query.eq('ai_reply_count', expectedReplyCount).is('booking_id', null)
          .eq('is_bot_paused', false).in('conversation_state', ['new', 'collecting'])
          .select('id').maybeSingle()
        if (error) return { error: error.message }
        return { stale: !data?.id }
      }
      const { error } = await query
      return error ? { error: error.message } : {}
    },
    async claimBookingConfirmation(id, expectedReplyCount) {
      const query = supabaseAdmin
        .from('service_requests')
        .update({ conversation_state: 'confirming', updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('conversation_state', 'collecting')
        .eq('is_bot_paused', false)
        .is('booking_id', null)
      if (expectedReplyCount !== undefined) query.eq('ai_reply_count', expectedReplyCount)
      const { data, error } = await query.select('id').maybeSingle()
      if (error) throw new Error(`Telegram booking claim failed: ${error.message}`)
      return Boolean(data?.id)
    },
    featuredStops: getFeaturedBusStopsByTownship,
    findStop: getBusStopById,
    extractIntent: extractBookingIntentFromHistory,
    generateReply: async (history, text) => {
      const [pricing, settings] = await Promise.all([fetchPricingData(), getPricingSettings()])
      return chat([...history, { role: 'user', content: text }], buildMessengerSystemPrompt({ ...pricing, settings }))
    },
    sendReply: sendMessage,
    sendChatAction: (chatId) => sendChatAction(chatId),
    answerCallbackQuery,
    prepareBooking: prepareTelegramBooking,
    loadProfile: loadTelegramProfile,
    saveProfile: saveTelegramProfile,
    choosePayment,
    receiveSlip,
    async createBooking(customerId, draft) {
      return createTelegramBooking(customerId, draft.pendingPayload)
    },
    async logError(message, context) {
      const { error } = await supabaseAdmin.from('webhook_error_log').insert({
        error_message: message,
        error_stack: null,
        event_data: context,
      })
      if (error) console.error('[Telegram] Failed to write webhook error log:', error.message)
    },
  }
}
