/** Telegram Bot API helpers for the MyanAnts customer bot. */

const TELEGRAM_API_URL = 'https://api.telegram.org/bot'

export interface TelegramInlineKeyboardButton {
  text: string
  callback_data: string
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][]
}

export interface TelegramSendMessageResponse {
  ok: boolean
  description?: string
  result?: unknown
}

function isDummyToken(token: string | undefined): boolean {
  if (!token?.trim()) return true
  const normalized = token.trim().toLowerCase()
  return (
    normalized === 'dummy' ||
    normalized === 'dummy-token' ||
    normalized.startsWith('your-') ||
    normalized.includes('replace') ||
    normalized.includes('<telegram')
  )
}

async function telegramRequest<T>(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (isDummyToken(token)) {
    throw new Error('TELEGRAM_BOT_TOKEN is missing or still contains a dummy value')
  }

  const response = await fetch(`${TELEGRAM_API_URL}${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  const responseBody = (await response.json().catch(() => null)) as T | null
  if (!response.ok || !responseBody) {
    throw new Error(`Telegram ${method} failed: ${JSON.stringify(responseBody)}`)
  }
  return responseBody
}

export async function sendMessage(
  chatId: string,
  text: string,
  replyMarkup?: TelegramInlineKeyboardMarkup,
  signal?: AbortSignal,
): Promise<void> {
  const body: Record<string, unknown> = { chat_id: chatId, text }
  if (replyMarkup) body.reply_markup = replyMarkup
  const responseBody = await telegramRequest<TelegramSendMessageResponse>('sendMessage', body, signal)
  if (responseBody.ok !== true) {
    throw new Error(`Telegram sendMessage failed: ${JSON.stringify(responseBody)}`)
  }
}

/**
 * Show the "typing…" indicator in the customer's chat.
 * Telegram keeps the action visible for about five seconds.
 */
export async function sendChatAction(chatId: string, action: 'typing' = 'typing'): Promise<void> {
  const responseBody = await telegramRequest<TelegramSendMessageResponse>('sendChatAction', {
    chat_id: chatId,
    action,
  })
  if (responseBody.ok !== true) {
    throw new Error(`Telegram sendChatAction failed: ${JSON.stringify(responseBody)}`)
  }
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  const body: Record<string, unknown> = { callback_query_id: callbackQueryId }
  if (text) body.text = text
  const responseBody = await telegramRequest<TelegramSendMessageResponse>('answerCallbackQuery', body)
  if (responseBody.ok !== true) {
    throw new Error(`Telegram answerCallbackQuery failed: ${JSON.stringify(responseBody)}`)
  }
}
