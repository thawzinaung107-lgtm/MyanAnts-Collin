import { test, expect } from '@playwright/test'
import { NextRequest } from 'next/server'
import { POST } from '../app/api/telegram/webhook/route'
import {
  verifyTelegramSecret,
  processTelegramUpdate,
  type TelegramWebhookDependencies,
} from '../lib/telegram-webhook'
import type { BookingIntent } from '../lib/claude'
import type { InsertMessageLog } from '../types/database'

type State = {
  externalIds: Set<string>
  records: InsertMessageLog[]
  replies: string[]
  errors: string[]
  requests: number
}

function makeState(): State {
  return { externalIds: new Set(), records: [], replies: [], errors: [], requests: 0 }
}

function makeDeps(state: State): TelegramWebhookDependencies {
  return {
    async findExternalMessage(id) {
      return state.externalIds.has(id)
    },
    async insertExternalMessage(message) {
      if (state.externalIds.has(message.external_message_id)) return { duplicate: true }
      state.externalIds.add(message.external_message_id)
      return {}
    },
    async logMessage(entry) {
      state.records.push(entry)
      return {}
    },
    async findServiceRequest() {
      return state.requests ? { id: 'request-1', ai_reply_count: 0, collected_fields_json: {} } : null
    },
    async createServiceRequest() {
      state.requests += 1
      return { id: 'request-1', ai_reply_count: 0, collected_fields_json: {} }
    },
    async loadConversationHistory() {
      return []
    },
    async updateServiceRequest() {
      return {}
    },
    async extractIntent(): Promise<BookingIntent | null> {
      return { intent: 'inquiry' }
    },
    async generateReply() {
      return 'synthetic reply'
    },
    async sendReply(_chatId, text) {
      state.replies.push(text)
    },
    async logError(message) {
      state.errors.push(message)
    },
  }
}

test.describe('Telegram webhook synthetic contract', () => {
  test('valid secret processes a text update and records a reply', async () => {
    const state = makeState()
    const started = performance.now()
    const result = await processTelegramUpdate(
      {
        update_id: 987654,
        message: { message_id: 123, chat: { id: 456789 }, text: 'စျေးနှုန်း မေးချင်ပါတယ်' },
      },
      makeDeps(state)
    )

    expect(verifyTelegramSecret('synthetic-secret', 'synthetic-secret')).toBe(true)
    expect(result.status).toBe(200)
    expect(result.body.status).toBe('ok')
    expect(state.records).toHaveLength(2)
    expect(state.records[0]?.channel).toBe('telegram')
    expect(state.records[0]?.sender_id).toBe('456789')
    expect(state.replies).toHaveLength(1)
    expect(result.body.response_time_ms).toBeLessThan(2000)
    expect(performance.now() - started).toBeLessThan(2000)
  })

  test('invalid and missing secrets return 401 before database work', async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'synthetic-secret'
    const payload = JSON.stringify({
      update_id: 987654,
      message: { chat: { id: 456789 }, text: 'မမှန်သော secret စမ်းသပ်ချက်' },
    })

    expect(verifyTelegramSecret('wrong-secret', 'synthetic-secret')).toBe(false)
    expect(verifyTelegramSecret(null, 'synthetic-secret')).toBe(false)

    const invalid = await POST(
      new NextRequest('http://localhost/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong-secret' },
        body: payload,
      })
    )
    const missing = await POST(
      new NextRequest('http://localhost/api/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      })
    )

    expect(invalid.status).toBe(401)
    expect(missing.status).toBe(401)
  })

  test('repeated update_id is deduplicated', async () => {
    const state = makeState()
    const deps = makeDeps(state)
    const payload = {
      update_id: 987655,
      message: { message_id: 124, chat: { id: 456789 }, text: 'ထပ်မေးချင်ပါတယ်' },
    }

    const first = await processTelegramUpdate(payload, deps)
    const second = await processTelegramUpdate(payload, deps)

    expect(first.body.status).toBe('ok')
    expect(second.status).toBe(200)
    expect(second.body.status).toBe('duplicate')
    expect(state.records).toHaveLength(2)
    expect(state.replies).toHaveLength(1)
  })

  test('non-text updates return 200 without a record', async () => {
    const state = makeState()
    const result = await processTelegramUpdate(
      { update_id: 987656, message: { message_id: 125, chat: { id: 456789 } } },
      makeDeps(state)
    )

    expect(result.status).toBe(200)
    expect(result.body.status).toBe('skipped_non_text')
    expect(state.records).toHaveLength(0)
    expect(state.requests).toBe(0)
  })
})
