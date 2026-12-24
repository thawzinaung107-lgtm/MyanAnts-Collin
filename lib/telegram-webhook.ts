import { timingSafeEqual } from 'node:crypto'
import { extractBookingIntentFromHistory, chat, MESSENGER_SYSTEM_PROMPT, type BookingIntent, type ChatMessage } from '@/lib/claude'
import { sendMessage } from '@/lib/telegram'
import { supabaseAdmin } from '@/lib/supabase'
import type { InsertMessageLog } from '@/types/database'

const HISTORY_WINDOW = 10
const TELEGRAM_CHANNEL = 'telegram' as const

export interface TelegramUpdate {
  update_id?: number
  message?: {
    message_id?: number
    chat?: { id?: number | string }
    text?: string
    date?: number
  }
}

interface TelegramExternalMessage {
  channel: typeof TELEGRAM_CHANNEL
  external_message_id: string
  sender_handle: string
  text_body: string
  received_at: string
  direction: 'inbound'
  message_type: 'text'
}

interface TelegramServiceRequest {
  id: string
  ai_reply_count?: number | null
  conversation_state?: string | null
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
  findServiceRequest: (chatId: string) => Promise<TelegramServiceRequest | null>
  createServiceRequest: (chatId: string) => Promise<TelegramServiceRequest | null>
  loadConversationHistory: (chatId: string) => Promise<ChatMessage[]>
  updateServiceRequest: (id: string, updates: Record<string, unknown>) => Promise<{ error?: string }>
  extractIntent: (history: ChatMessage[], text: string) => Promise<BookingIntent | null>
  generateReply: (history: ChatMessage[], text: string) => Promise<string>
  sendReply: (chatId: string, text: string) => Promise<void>
  logError: (message: string, context: Record<string, unknown>) => Promise<void>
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
  intent: BookingIntent | null
): Record<string, unknown> {
  if (!intent) return existing
  const fields: Record<string, unknown> = { ...existing }
  if (intent.service_type) fields.service_type = intent.service_type
  if (intent.date) fields.date = intent.date
  if (intent.shift) fields.shift = intent.shift
  if (intent.township) fields.township = intent.township
  if (intent.bus_stop) fields.bus_stop = intent.bus_stop
  if (intent.address) fields.address = intent.address
  if (intent.team_size) fields.team_size = intent.team_size
  if (intent.customer_name) fields.customer_name = intent.customer_name
  if (intent.phone) fields.phone = intent.phone
  return fields
}

export async function processTelegramUpdate(
  update: TelegramUpdate,
  deps: TelegramWebhookDependencies
): Promise<TelegramWebhookResult> {
  const message = update.message
  if (!message || typeof message.text !== 'string') {
    return { status: 200, body: { status: 'skipped_non_text' } }
  }

  if (typeof update.update_id !== 'number' || !Number.isInteger(update.update_id)) {
    return { status: 400, body: { status: 'invalid_update' } }
  }

  const chatIdValue = message.chat?.id
  if (chatIdValue === undefined || chatIdValue === null) {
    return { status: 400, body: { status: 'invalid_update' } }
  }

  const chatId = String(chatIdValue)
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
    text_body: message.text,
    received_at: message.date ? new Date(message.date * 1000).toISOString() : new Date().toISOString(),
    direction: 'inbound',
    message_type: 'text',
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
    message_text: message.text,
    message_type: 'text',
    related_booking_id: null,
  })
  if (inboundLogResult.error) {
    await deps.logError(inboundLogResult.error, { stage: 'log_inbound', update_id: update.update_id })
    return { status: 500, body: { status: 'error' } }
  }

  const serviceRequest =
    (await deps.findServiceRequest(chatId)) ?? (await deps.createServiceRequest(chatId))
  if (!serviceRequest?.id) {
    await deps.logError('Failed to find or create Telegram service request', {
      stage: 'service_request',
      update_id: update.update_id,
      chat_id: chatId,
    })
    return { status: 500, body: { status: 'error' } }
  }

  try {
    const history = await deps.loadConversationHistory(chatId)
    const intent = await deps.extractIntent(history, message.text)
    const reply = await deps.generateReply(history, message.text)
    const collectedFields = mergeIntentFields(serviceRequest.collected_fields_json ?? {}, intent)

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

    try {
      await deps.sendReply(chatId, reply)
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
      message_type: 'text',
      related_booking_id: null,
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
    async findServiceRequest(chatId) {
      const { data, error } = await supabaseAdmin
        .from('service_requests')
        .select('id, ai_reply_count, conversation_state, collected_fields_json')
        .eq('source_channel', TELEGRAM_CHANNEL)
        .eq('reply_channel_user_id', chatId)
        .not('conversation_state', 'in', '(completed,cancelled,handed_off,closed)')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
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
        .select('id, ai_reply_count, conversation_state, collected_fields_json')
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
    extractIntent: extractBookingIntentFromHistory,
    generateReply: (history, text) => chat([...history, { role: 'user', content: text }], MESSENGER_SYSTEM_PROMPT),
    sendReply: sendMessage,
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
