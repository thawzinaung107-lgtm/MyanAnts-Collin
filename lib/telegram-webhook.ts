import { timingSafeEqual } from 'node:crypto'
import { extractBookingIntentFromHistory, chat, MESSENGER_SYSTEM_PROMPT, type BookingIntent, type ChatMessage } from '@/lib/claude'
import { answerCallbackQuery, sendMessage, type TelegramInlineKeyboardMarkup } from '@/lib/telegram'
import {
  createTelegramBooking,
  getMissingTelegramBookingFields,
  prepareTelegramBooking,
  type TelegramBookingDraft,
  type TelegramBookingFields,
} from '@/lib/telegram-booking'
import { supabaseAdmin } from '@/lib/supabase'
import type { Booking } from '@/types/database'
import type { InsertMessageLog } from '@/types/database'

const HISTORY_WINDOW = 10
const TELEGRAM_CHANNEL = 'telegram' as const
const CONFIRM_CALLBACK = 'TG_BOOKING_CONFIRM'
const EDIT_CALLBACK = 'TG_BOOKING_EDIT'

export interface TelegramUpdate {
  update_id?: number
  message?: {
    message_id?: number
    chat?: { id?: number | string }
    text?: string
    date?: number
  }
  callback_query?: {
    id?: string
    data?: string
    from?: { id?: number | string }
    message?: {
      message_id?: number
      chat?: { id?: number | string }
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
  findExternalMessage: (externalMessageId: string) => Promise<boolean>
  insertExternalMessage: (message: TelegramExternalMessage) => Promise<{ duplicate?: boolean; error?: string }>
  logMessage: (entry: InsertMessageLog) => Promise<{ error?: string }>
  findServiceRequest: (chatId: string, includeClosed?: boolean) => Promise<TelegramServiceRequest | null>
  createServiceRequest: (chatId: string) => Promise<TelegramServiceRequest | null>
  loadConversationHistory: (chatId: string) => Promise<ChatMessage[]>
  updateServiceRequest: (id: string, updates: Record<string, unknown>) => Promise<{ error?: string }>
  claimBookingConfirmation: (id: string) => Promise<boolean>
  extractIntent: (history: ChatMessage[], text: string) => Promise<BookingIntent | null>
  generateReply: (history: ChatMessage[], text: string) => Promise<string>
  sendReply: (chatId: string, text: string, replyMarkup?: TelegramInlineKeyboardMarkup) => Promise<void>
  answerCallbackQuery?: (callbackQueryId: string, text?: string) => Promise<void>
  prepareBooking?: (chatId: string, fields: TelegramBookingFields) => Promise<TelegramBookingDraft>
  createBooking?: (customerId: string, draft: TelegramBookingDraft) => Promise<Booking>
  logError: (message: string, context: Record<string, unknown>) => Promise<void>
}

function isTelegramStartCommand(text: string): boolean {
  return /^\/start(?:@\w+)?(?:\s|$)/i.test(text.trim())
}

function telegramWelcomeMessage(): string {
  return [
    'မင်္ဂလာပါရှင်! မြန်အံ့ Home Service ကနေ ကြိုဆိုပါတယ်ရှင်။',
    '',
    'ဝန်ဆောင်မှုနှင့် ဈေးနှုန်းများ:',
    '• 3 နာရီ Standard — 50,000 ကျပ်',
    '• 3 နာရီ VIP — 75,000 ကျပ်',
    '• 8 နာရီ Standard — ရက်သတ္တပတ်အတွင်း 110,000 ကျပ်၊ စနေ/တနင်္ဂနွေ 135,000 ကျပ်',
    '• 8 နာရီ VIP — 160,000 ကျပ်',
    '',
    'ဘိုကင်တင်ရန် လိုချင်တဲ့ ဝန်ဆောင်မှုနဲ့ ရက်ကို ပြောပြပေးပါရှင်။',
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
  return request.conversation_state === 'collecting' ||
    Object.keys(request.collected_fields_json ?? {}).some((key) => key !== 'awaiting_field')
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

function mergeIntentFields(
  existing: Record<string, unknown>,
  intent: BookingIntent | null,
  messageText = '',
): Record<string, unknown> {
  const fields: Record<string, unknown> = { ...existing }
  if (intent?.service_type) fields.service_type = intent.service_type
  if (intent?.date) fields.date = intent.date
  if (intent?.shift) fields.shift = intent.shift
  if (intent?.township) fields.township = intent.township
  if (intent?.bus_stop) fields.bus_stop = intent.bus_stop
  if (intent?.address) fields.address = intent.address
  if (intent?.team_size) fields.team_size = intent.team_size
  if (intent?.customer_name) fields.customer_name = intent.customer_name
  if (intent?.phone) fields.phone = intent.phone

  // A side question is answered by the AI, never parsed as a name/phone answer —
  // otherwise the question text itself would be stored as the customer's name.
  if (isSideQuestionIntent(intent)) return fields

  const phoneMatch = messageText.match(/(?<!\d)09(?:[\s-]?\d){7,9}(?!\d)/)
  if (!fields.phone && phoneMatch?.[0]) {
    fields.phone = phoneMatch[0].replace(/[\s-]/g, '')
  }

  const withoutPhone = phoneMatch ? messageText.replace(phoneMatch[0], ' ') : messageText
  const nameRemainder = withoutPhone
    .replace(/(?:အမည်|နာမည်|name)\s*[:：-]?/gi, ' ')
    .replace(/(?:ဖုန်းနံပါတ်|ဖုန်း|phone)\s*[:：-]?/gi, ' ')
    .replace(/[၊,၊။:：-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!fields.customer_name && nameRemainder && (phoneMatch || fields.awaiting_field === 'customer_name')) {
    fields.customer_name = nameRemainder
  }
  if (fields.awaiting_field === 'customer_name' && !fields.customer_name && messageText.trim()) {
    fields.customer_name = messageText.trim().replace(/^(?:အမည်|နာမည်|name)\s*[:：-]?\s*/i, '').trim()
  }

  return fields
}

function questionForMissingField(field: string): string {
  const questions: Record<string, string> = {
    service_type: 'ဘယ်ဝန်ဆောင်မှု အမျိုးအစား လိုချင်ပါသလဲရှင်?',
    customer_name: 'Booking အတွက် အမည်လေး ပြောပြပေးပါရှင်?',
    phone: 'ဆက်သွယ်ရန် 09 နဲ့ စတဲ့ ဖုန်းနံပါတ်လေး ပြောပြပေးပါရှင်?',
    date: 'ဘယ်ရက် ဝန်ဆောင်မှု လိုချင်ပါသလဲရှင်?',
    shift: 'ဘယ်အချိန်ဆိုင်း လိုချင်ပါသလဲရှင်? (မနက်ဆိုင်း/နေ့ဆိုင်း)',
    township: 'ဘယ်မြို့နယ်မှာ ဝန်ဆောင်မှုယူမလဲ ပြောပြပေးပါရှင်?',
    bus_stop: 'အနီးဆုံးကားမှတ်တိုင်လေး ပြောပြပေးပါရှင်?',
    address: 'ဝန်ဆောင်မှုပေးမည့် လိပ်စာလေး ပြောပြပေးပါရှင်?',
  }
  return questions[field] ?? `Booking အတွက် ${field} အချက်အလက်လေး ပြောပြပေးပါရှင်?`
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
    await deps.logError(error instanceof Error ? error.message : String(error), {
      ...context,
      stage: 'telegram_answer_callback',
    })
  }
}

async function handleTelegramCallback(
  callback: NonNullable<TelegramUpdate['callback_query']>,
  chatId: string,
  serviceRequest: TelegramServiceRequest,
  deps: TelegramWebhookDependencies,
): Promise<{
  text: string
  relatedBookingId?: string
  requestFinalized?: boolean
}> {
  const callbackUserId = callback.from?.id
  if (callbackUserId !== undefined && String(callbackUserId) !== chatId) {
    await answerCallback(deps, callback.id, 'ဒီ booking ကို အတည်ပြုခွင့် မရှိပါ', { chat_id: chatId, callback_user_id: String(callbackUserId) })
    return { text: 'ဒီ button ကို အသုံးပြုခွင့် မရှိပါရှင်' }
  }

  const action = parseCallbackData(callback.data)
  if (!action) {
    await answerCallback(deps, callback.id, 'မမှန်ကန်သော button ဖြစ်ပါတယ်', { chat_id: chatId, callback_data: callback.data })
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
    return { text: 'ဘာကို ပြင်ချင်ပါသလဲရှင်? ပြင်ချင်တဲ့ အချက်အလက်ကို ပြန်ပို့ပေးပါ' }
  }

  if (!deps.prepareBooking || !deps.createBooking) {
    throw new Error('Telegram booking dependencies are not configured')
  }

  const claimed = await deps.claimBookingConfirmation(serviceRequest.id)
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
  return {
    text: `Booking #${booking.booking_number} မှတ်သားပြီးပါပြီရှင် ✅\nငွေလက်ခံရရှိပါက ဝန်ဆောင်မှုအဖွဲ့ ဆက်သွယ်ပေးပါမယ်`,
    relatedBookingId: booking.id,
    requestFinalized: true,
  }
}

export async function processTelegramUpdate(
  update: TelegramUpdate,
  deps: TelegramWebhookDependencies
): Promise<TelegramWebhookResult> {
  const message = update.message
  const callback = update.callback_query
  const isCallback = Boolean(callback)
  if (!callback && (!message || typeof message.text !== 'string')) {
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
  const inboundText = callback?.data ?? message?.text ?? ''
  const externalId = externalMessageId(update.update_id)
  const startedAt = performance.now()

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
    await deps.logError(insertResult.error, { stage: 'insert_external_message', update_id: update.update_id })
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
    await deps.logError(inboundLogResult.error, { stage: 'log_inbound', update_id: update.update_id })
    return { status: 500, body: { status: 'error' } }
  }

  const serviceRequest =
    (await deps.findServiceRequest(chatId, isCallback)) ?? (await deps.createServiceRequest(chatId))
  if (!serviceRequest?.id) {
    await deps.logError('Failed to find or create Telegram service request', {
      stage: 'service_request',
      update_id: update.update_id,
      chat_id: chatId,
    })
    return { status: 500, body: { status: 'error' } }
  }

  try {
    let reply: string
    let replyMarkup: TelegramInlineKeyboardMarkup | undefined
    let relatedBookingId: string | null = null

    if (callback) {
      const callbackResult = await handleTelegramCallback(callback, chatId, serviceRequest, deps)
      reply = callbackResult.text
      relatedBookingId = callbackResult.relatedBookingId ?? null
    } else {
      const messageText = message?.text ?? ''
      const textAction = parseTextAction(messageText)
      if (isTelegramStartCommand(messageText)) {
        reply = telegramWelcomeMessage()
      } else if (textAction) {
        const callbackResult = await handleTelegramCallback({
          id: undefined,
          data: textAction === 'confirm' ? CONFIRM_CALLBACK : EDIT_CALLBACK,
          from: { id: chatId },
          message: { chat: { id: chatId } },
        }, chatId, serviceRequest, deps)
        reply = callbackResult.text
        relatedBookingId = callbackResult.relatedBookingId ?? null
      } else {
        const currentFields = { ...(serviceRequest.collected_fields_json ?? {}) }
        const inBookingFlow = isActiveBookingRequest(serviceRequest)
        const history = await deps.loadConversationHistory(chatId)
        const currentMissingFields = getMissingTelegramBookingFields(currentFields)
        const intent = inBookingFlow && currentMissingFields.length === 0
          ? null
          : await deps.extractIntent(history, messageText)

        if (!inBookingFlow && !isBookingIntent(intent)) {
          reply = await deps.generateReply(history, messageText)
        } else {
          let collectedFields = mergeIntentFields(currentFields, intent, messageText)
          const missingFields = getMissingTelegramBookingFields(collectedFields)

          if (missingFields.length === 0 && deps.prepareBooking) {
            delete collectedFields.awaiting_field
            try {
              const draft = await deps.prepareBooking(chatId, collectedFields)
              collectedFields = { ...collectedFields, ...draft.persistedFields }
              reply = draft.confirmationText
              replyMarkup = callbackKeyboard()
              const draftUpdate = await deps.updateServiceRequest(serviceRequest.id, {
                collected_fields_json: collectedFields,
                customer_id: draft.customerId,
                original_extracted_json: intent,
                conversation_state: 'collecting',
                ai_reply_count: (serviceRequest.ai_reply_count ?? 0) + 1,
                last_ai_reply_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              if (draftUpdate.error) throw new Error(`Telegram draft update failed: ${draftUpdate.error}`)
            } catch (error) {
              await deps.logError(error instanceof Error ? error.message : String(error), {
                stage: 'telegram_prepare_booking',
                update_id: update.update_id,
                chat_id: chatId,
              })
              const errorMessage = error instanceof Error ? error.message : String(error)
              reply = errorMessage.includes('No workers available')
                ? 'ဒီရက်နဲ့အချိန်မှာ ဝန်ဆောင်မှုပေးနိုင်မယ့်အဖွဲ့ မရှိသေးပါဘူးရှင်။ အခြားရက်/အချိန် ပြောပြပါနော်။'
                : 'Booking အချက်အလက် ပြည့်စုံပါပြီရှင်။ ဝန်ဆောင်မှုကို စစ်ဆေးနေပါတယ်၊ ခဏအကြာ ပြန်ကြိုးစားပေးပါနော်။'
            }
          } else {
            const nextMissingField = missingFields[0]
            collectedFields = { ...collectedFields, awaiting_field: nextMissingField }
            const nextQuestion = questionForMissingField(nextMissingField)
            // A side question mid-collection must not stall the booking: answer it, then keep asking.
            reply = nextQuestion
            if (isSideQuestionIntent(intent)) {
              try {
                reply = `${await deps.generateReply(history, messageText)}\n\n${nextQuestion}`
              } catch (error) {
                // AI unavailable — fall back to the next question so collection keeps moving.
                await deps.logError(error instanceof Error ? error.message : String(error), {
                  stage: 'telegram_side_question_reply',
                  update_id: update.update_id,
                  chat_id: chatId,
                })
              }
            }
          }

          if (!replyMarkup) {
            const requestUpdate = await deps.updateServiceRequest(serviceRequest.id, {
              collected_fields_json: collectedFields,
              original_extracted_json: intent,
              conversation_state: 'collecting',
              ai_reply_count: (serviceRequest.ai_reply_count ?? 0) + 1,
              last_ai_reply_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            if (requestUpdate.error) {
              await deps.logError(requestUpdate.error, { stage: 'update_service_request', update_id: update.update_id })
            }
          }
        }
      }
    }

    try {
      await deps.sendReply(chatId, reply, replyMarkup)
    } catch (error) {
      await deps.logError(error instanceof Error ? error.message : String(error), {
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
      await deps.logError(outboundLogResult.error, { stage: 'log_outbound', update_id: update.update_id })
    }

    return {
      status: 200,
      body: { status: 'ok', response_time_ms: Math.round(performance.now() - startedAt) },
    }
  } catch (error) {
    await deps.logError(error instanceof Error ? error.message : String(error), {
      stage: 'process_update',
      update_id: update.update_id,
      chat_id: chatId,
    })
    return { status: 500, body: { status: 'error' } }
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
        .select('id, ai_reply_count, conversation_state, status, customer_id, booking_id, collected_fields_json')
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
        .select('id, ai_reply_count, conversation_state, status, customer_id, booking_id, collected_fields_json')
        .single()
      if (error) return null
      return data as TelegramServiceRequest
    },
    async loadConversationHistory(chatId) {
      const { data, error } = await supabaseAdmin
        .from('message_log')
        .select('direction, message_text')
        .or(`sender_id.eq.${chatId},recipient_id.eq.${chatId}`)
        .eq('channel', TELEGRAM_CHANNEL)
        .order('created_at', { ascending: false })
        .limit(HISTORY_WINDOW)
      if (error) throw new Error(`Telegram history lookup failed: ${error.message}`)
      return (data ?? [])
        .reverse()
        .filter((row) => row.message_text)
        .map((row) => ({
          role: row.direction === 'inbound' ? 'user' : 'assistant',
          content: row.message_text as string,
        }))
    },
    async updateServiceRequest(id, updates) {
      const { error } = await supabaseAdmin.from('service_requests').update(updates).eq('id', id)
      return error ? { error: error.message } : {}
    },
    async claimBookingConfirmation(id) {
      const { data, error } = await supabaseAdmin
        .from('service_requests')
        .update({ conversation_state: 'confirming', updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('conversation_state', 'collecting')
        .is('booking_id', null)
        .select('id')
        .maybeSingle()
      if (error) throw new Error(`Telegram booking claim failed: ${error.message}`)
      return Boolean(data?.id)
    },
    extractIntent: extractBookingIntentFromHistory,
    generateReply: (history, text) => chat([...history, { role: 'user', content: text }], MESSENGER_SYSTEM_PROMPT),
    sendReply: sendMessage,
    answerCallbackQuery,
    prepareBooking: prepareTelegramBooking,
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
