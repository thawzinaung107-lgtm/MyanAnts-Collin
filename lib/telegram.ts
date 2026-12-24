/** Telegram Bot API helpers for the MyanAnts customer bot. */

const TELEGRAM_API_URL = 'https://api.telegram.org/bot'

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

export async function sendMessage(chatId: string, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (isDummyToken(token)) {
    throw new Error('TELEGRAM_BOT_TOKEN is missing or still contains a dummy value')
  }

  const response = await fetch(`${TELEGRAM_API_URL}${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  })

  const responseBody = (await response.json().catch(() => null)) as TelegramSendMessageResponse | null
  if (!response.ok || responseBody?.ok !== true) {
    throw new Error(`Telegram sendMessage failed: ${JSON.stringify(responseBody)}`)
  }
}
