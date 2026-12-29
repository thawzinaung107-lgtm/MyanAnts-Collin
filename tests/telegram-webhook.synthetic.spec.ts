import { test, expect } from '@playwright/test'
import { mock } from 'node:test'
import { TEMPLATES } from '@/lib/messenger'
import { PAYMENT_INFO_LINES } from '@/lib/payment-info'
import { buildTelegramConfirmationText, needsTelegramPayment, saveTelegramProfile } from '@/lib/telegram-booking'
import { extractKeywordFields } from '@/lib/telegram-fallback'
import { NextRequest } from 'next/server'
import { POST } from '../app/api/telegram/webhook/route'
import {
  verifyTelegramSecret,
  processTelegramUpdate,
  type TelegramWebhookDependencies,
} from '../lib/telegram-webhook'
import type { BookingIntent } from '../lib/claude'
import type { InsertMessageLog, Booking } from '../types/database'
import type { TelegramBookingDraft, TelegramBookingFields } from '../lib/telegram-booking'
import type { TelegramInlineKeyboardMarkup } from '../lib/telegram'

type State = {
  externalIds: Set<string>
  records: InsertMessageLog[]
  replies: string[]
  replyMarkups: Array<TelegramInlineKeyboardMarkup | undefined>
  errors: string[]
  requests: number
  fields: Record<string, unknown>
  bookingId: string | null
  conversationState: string
  updatedAt?: string
  bookingCreates: number
  intent: BookingIntent | null
  failIntentExtraction: boolean
  failAiReply: boolean
  extractCalls: number
  aiReplyCalls: number
  typingCalls: number
  callbackAnswers: string[]
}

const completeFields: Record<string, unknown> = {
  service_type: '3hr standard',
  date: '2027-01-15',
  shift: 'morning',
  township: 'Bahan',
  bus_stop: 'Shwe Dagon Pagoda',
  address: '12 Bo Gyoke Road',
  customer_name: 'Synthetic Customer',
  phone: '09999999999',
  team_size: 1,
}

function makeState(fields: Record<string, unknown> = {}): State {
  return {
    externalIds: new Set(),
    records: [],
    replies: [],
    replyMarkups: [],
    errors: [],
    requests: Object.keys(fields).length > 0 ? 1 : 0,
    fields: { ...fields },
    bookingId: null,
    conversationState: Object.keys(fields).length > 0 ? 'collecting' : 'new',
    bookingCreates: 0,
    intent: null,
    failIntentExtraction: false,
    failAiReply: false,
    extractCalls: 0,
    aiReplyCalls: 0,
    typingCalls: 0,
    callbackAnswers: [],
  }
}

function makeDeps(state: State): TelegramWebhookDependencies {
  let replyCount = 0
  const draft: TelegramBookingDraft = {
    customerId: 'customer-1',
    pendingPayload: {
      serviceId: 'service-1',
      serviceName: '3hr Standard',
      durationHours: 3,
      tier: 'standard',
      date: '2027-01-15',
      shift: 'morning',
      township: 'Bahan',
      teamSize: 1,
      basePrice: 50000,
      urgentFee: 0,
      holidayFee: 0,
      addonsTotal: 0,
      discount: 0,
      totalPrice: 50000,
      packageId: 'none',
      sessionLabel: 'none',
    },
    confirmationText: 'synthetic confirmation',
    persistedFields: { ...state.fields },
  }

  return {
    featuredStops: async () => [],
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
    async findServiceRequest(_chatId, includeClosed) {
      return state.requests
        ? {
            id: 'request-1',
            updated_at: state.updatedAt,
            ai_reply_count: replyCount,
            conversation_state: state.bookingId ? 'completed' : state.conversationState,
            status: state.bookingId ? 'completed' : 'new',
            booking_id: state.bookingId,
            collected_fields_json: state.fields,
          }
        : null
    },
    async createServiceRequest() {
      state.requests += 1
      return { id: 'request-1', ai_reply_count: 0, collected_fields_json: state.fields }
    },
    async loadConversationHistory() {
      return []
    },
    async updateServiceRequest(_id, updates, expectedReplyCount) {
      if (expectedReplyCount !== undefined && replyCount !== expectedReplyCount) return { stale: true }
      if (typeof updates.ai_reply_count === 'number') replyCount = updates.ai_reply_count
      if (typeof updates.updated_at === 'string') state.updatedAt = updates.updated_at
      if (typeof updates.collected_fields_json === 'object' && updates.collected_fields_json !== null) {
        state.fields = updates.collected_fields_json as Record<string, unknown>
      }
      if (typeof updates.booking_id === 'string') state.bookingId = updates.booking_id
      if (typeof updates.conversation_state === 'string') state.conversationState = updates.conversation_state
      return {}
    },
    async claimBookingConfirmation() {
      if (state.conversationState !== 'collecting' || state.bookingId) return false
      state.conversationState = 'confirming'
      return true
    },
    async extractIntent(): Promise<BookingIntent | null> {
      state.extractCalls += 1
      if (state.failIntentExtraction) throw new Error('synthetic extractor failure')
      return state.intent
    },
    async generateReply() {
      state.aiReplyCalls += 1
      if (state.failAiReply) throw new Error('synthetic reply failure')
      return 'synthetic reply'
    },
    async sendReply(_chatId, text, replyMarkup) {
      state.replies.push(text)
      state.replyMarkups.push(replyMarkup && 'inline_keyboard' in replyMarkup ? replyMarkup : undefined)
    },
    async sendChatAction() {
      state.typingCalls += 1
    },
    async answerCallbackQuery(_id, text) {
      if (text) state.callbackAnswers.push(text)
    },
    async prepareBooking(_chatId: string, fields: TelegramBookingFields) {
      return { ...draft, persistedFields: { ...fields } }
    },
    async createBooking() {
      state.bookingCreates += 1
      return {
        id: `booking-${state.bookingCreates}`,
        booking_number: `MA-20270115-${String(state.bookingCreates).padStart(3, '0')}`,
      } as Booking
    },
    async logError(message) {
      state.errors.push(message)
    },
  }
}

function callbackUpdate(updateId: number, data = 'TG_BOOKING_CONFIRM') {
  return {
    update_id: updateId,
    callback_query: {
      id: `callback-${updateId}`,
      data,
      from: { id: 456789 },
      message: { message_id: updateId, chat: { id: 456789 } },
    },
  }
}

function expectRecovery(state: State) {
  const buttons = state.replyMarkups.at(-1)?.inline_keyboard.flat()
  expect(buttons).toEqual([
    { text: '▶️ ဆက်လုပ်မယ်', callback_data: 'BOOKING:RESUME' },
    { text: '🔄 အစကနေ ပြန်စမယ်', callback_data: 'BOOKING:RESTART' },
  ])
  for (const button of buttons ?? []) expect(button.text.length).toBeLessThanOrEqual(20)
}

test.describe('Telegram webhook synthetic contract', () => {
  for (const action of ['/start', 'BOOKING:RESTART']) {
    test(`${action} resets all fields before the next service selection`, async () => {
      const state = makeState({ ...completeFields, location_source: 'bus_stop', bus_stop_name: 'Old', bus_stop_id: 'old',
        location_lat: 16.8, location_lng: 96.1, pin_session_id: 'old', pin_expires_at: Date.now() + 5000, service_id: 'std3' })
      const deps = makeDeps(state)
      await processTelegramUpdate(callbackUpdate(1, 'TG_BOOKING_EDIT'), deps)
      await processTelegramUpdate(action === '/start' ? { update_id: 2, message: { chat: { id: 456789 }, text: action } }
        : callbackUpdate(2, action), deps)
      expect(state.fields).toEqual({})
      expect(state.replyMarkups.at(-1)?.inline_keyboard.flat()[0].callback_data).toMatch(/^TG_FIELD\|service\|/)
      await processTelegramUpdate(callbackUpdate(3, 'TG_FIELD|service|3hr vip'), deps)
      expect(state.fields).toEqual({ service_type: '3hr vip', awaiting_field: 'ရက်' })
      expect(state.bookingCreates).toBe(0)
    })
  }

  test('greetings and FAQ preserve the draft, Resume restores the confirmation card', async () => {
    const state = makeState(completeFields)
    const deps = makeDeps(state)
    let id = 0
    for (const text of ['Hi', 'မင်္ဂလာပါရှင်။', 'Do you bring cleaning supplies?']) {
      await processTelegramUpdate({ update_id: ++id, message: { chat: { id: 456789 }, text } }, deps)
      expectRecovery(state)
      expect(state.replies.at(-1)).toContain('Bahan')
      expect(state.fields).toEqual(completeFields)
    }
    expect(state.replies.at(-1)).toMatch(/^synthetic reply/)
    expect(state.aiReplyCalls).toBe(1)
    await processTelegramUpdate(callbackUpdate(++id, 'BOOKING:RESUME'), deps)
    expect(state.replies.at(-1)).toBe('synthetic confirmation')
    expect(state.bookingCreates).toBe(0)
  })

  test('expired confirmation cannot be resumed or confirmed from an old button', async () => {
    for (const action of ['Hi', 'BOOKING:RESUME', 'TG_BOOKING_CONFIRM']) {
      const state = makeState({ ...completeFields, pin_session_id: 'expired' })
      state.updatedAt = new Date(Date.now() - 86400001).toISOString()
      await processTelegramUpdate(action === 'Hi' ? { update_id: 1, message: { chat: { id: 456789 }, text: action } }
        : callbackUpdate(1, action), makeDeps(state))
      expect(state.fields).toEqual({})
      expect(state.replyMarkups[0]?.inline_keyboard.flat().every(b => b.callback_data?.startsWith('TG_FIELD|service|'))).toBe(true)
      expect(state.bookingCreates).toBe(0)
    }
  })

  test('saved address choice accepts recovery without accepting a typed selection; /start clears it', async () => {
    const fields = { service_type: '3hr standard', date: '2027-01-15', shift: 'morning', awaiting_field: 'address_choice',
      saved_location: { township: 'Bahan', address: 'Old street', bus_stop: 'Old stop' } }
    const state = makeState(fields)
    const deps = makeDeps(state)
    await processTelegramUpdate({ update_id: 1, message: { chat: { id: 456789 }, text: 'ဟယ်လို' } }, deps)
    expectRecovery(state)
    expect(state.fields).toEqual(fields)
    await processTelegramUpdate(callbackUpdate(2, 'BOOKING:RESUME'), deps)
    expect(state.replyMarkups.at(-1)?.inline_keyboard.flat().map(b => b.text)).toEqual(['အရင်လိပ်စာ', 'လိပ်စာအသစ်'])
    await processTelegramUpdate({ update_id: 3, message: { chat: { id: 456789 }, text: '/start' } }, deps)
    expect(state.fields).toEqual({})
    expect(state.replies.at(-1)).not.toContain('Old street')
  })

  test('overlapping shift taps show one address prompt and no township follow-up', async () => {
    const state = makeState({
      service_type: '3hr standard', date: '2027-01-15', awaiting_field: 'အချိန်ဆိုင်း',
      saved_location: { township: 'Bahan', address: 'Old street', bus_stop: 'Old stop' },
    })
    const deps = makeDeps(state)
    await Promise.all([98, 99].map(id => processTelegramUpdate(callbackUpdate(id, 'TG_FIELD|shift|noon'), deps)))
    expect(state.replies).toHaveLength(1)
    expect(state.replies[0]).toContain('Old street')
    expect(state.replies[0]).not.toContain('ဘယ်မြို့နယ်')
    expect(state.fields.awaiting_field).toBe('address_choice')
    expect(state.errors).toEqual([])
  })

  for (const [choice, phone] of [['old', 'skip'], ['new', 'old'], ['new', 'new']]) {
    test(`returning chat: wait for one address choice, ${choice} address, ${phone} phone`, async () => {
      const state = makeState()
      const deps = makeDeps(state)
      const location = { township: 'Bahan', address: 'Old street', bus_stop: 'Old stop' }
      deps.loadProfile = async () => ({ customer_name: 'ကိုထူးဝေကျော်', phone: '09111111456', saved_location: location })
      deps.saveProfile = saveTelegramProfile
      let id = 100
      const send = (text: string) => processTelegramUpdate({ update_id: id++, message: { chat: { id: 456789 }, text } }, deps)
      const tap = (data: string) => processTelegramUpdate(callbackUpdate(id++, data), deps)
      await send('/start')
      expect(state.replies[0]).toContain('ကိုထူးဝေကျော်၊ ပြန်တွေ့ရတာ')
      for (const data of ['service|3hr standard', 'date|tomorrow', 'shift|noon']) await tap('TG_FIELD|' + data)
      expect(state.replies.filter(r => r.includes('ပြန်တွေ့ရတာ'))).toHaveLength(1)
      expect(state.replies.at(-1)).toContain('Old street')
      expect(state.replies.at(-1)).not.toContain('ဘယ်မြို့နယ်')
      expect(state.replyMarkups.at(-1)?.inline_keyboard.flat().map(b => b.text)).toEqual(['အရင်လိပ်စာ', 'လိပ်စာအသစ်'])
      await send('ဟုတ်ကဲ့')
      await send('ဗဟန်း')
      await tap('TG_FIELD|shift|noon')
      await tap('TG_ADDR|old|other-request')
      expect(state.replies).toHaveLength(4)
      expect(state.extractCalls).toBe(0)
      expect(state.fields.awaiting_field).toBe('address_choice')
      expect(state.fields.township).toBeUndefined()
      await tap(`TG_ADDR|${choice}|request-1`)
      if (choice === 'new') {
        expect(state.fields.awaiting_field).toBe('မြို့နယ်')
        expect(state.replies.at(-1)).toContain('ဘယ်မြို့နယ်')
        await send('လှိုင်')
        await send('New street')
        state.intent = { intent: 'booking', bus_stop: 'New stop', phone: '09999999999' }
        await send('New stop')
        expect(state.fields.awaiting_field).toBe('phone_choice')
        expect(state.fields.phone).toBeUndefined()
        expect(state.replies.at(-1)).toContain('အရင်နံပါတ် 09•••456 ပဲလားရှင်၊ အသစ်လားရှင်')
        const buttons = state.replyMarkups.at(-1)?.inline_keyboard.flat()
        expect(buttons?.map(b => b.text)).toEqual(['အရင်နံပါတ်', 'နံပါတ်အသစ်'])
        expect(JSON.stringify(buttons)).not.toContain('09111111456')
        await tap('TG_PHONE|old|other-request')
        await tap('TG_ADDR|old|request-1')
        await tap('TG_BOOKING_CONFIRM')
        // Two location prompts each have a native keyboard, then an acknowledgement
        // removes it before the saved-phone inline buttons.
        expect(state.replies).toHaveLength(11)
        expect(state.bookingCreates).toBe(0)
        const phoneChoice = buttons?.[phone === 'old' ? 0 : 1]?.callback_data
        if (!phoneChoice) throw new Error('Expected a phone callback button')
        await tap(phoneChoice)
        if (phone === 'new') {
          expect(state.replies.at(-1)).toContain('ဖုန်းနံပါတ်')
          await send('123')
          expect(state.fields.awaiting_field).toBe('ဖုန်းနံပါတ်')
          await send('၀၉-၂၂၂၂၂၂၂၂၂')
        }
      } else {
        expect(state.replies).toHaveLength(5)
      }
      expect(state.replies.at(-1)).toContain('synthetic confirmation')
      expect(state.replies.join(' ')).not.toMatch(/09111111456|09999999999|09222222222/)
      expect(state.fields.saved_phone).toBeUndefined()
      const updates: unknown[] = []
      mock.method(globalThis, 'fetch', async (input: Request | string | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input))
        if (url.pathname.endsWith('/customers') && init?.method === 'PATCH') {
          updates.push({ ...JSON.parse(String(init.body)), ...Object.fromEntries(url.searchParams) })
          return Response.json({ id: 'customer-1' })
        }
        if (!url.pathname.endsWith('/customer_addresses')) throw new Error('Unexpected request')
        return Response.json(init?.method === 'GET' ? [] : { id: 'address-1' })
      })
      try {
        await tap('TG_BOOKING_CONFIRM')
      } finally {
        mock.restoreAll()
      }
      expect(state.errors).toEqual([])
      expect(updates).toHaveLength(1)
      expect(updates[0]).toMatchObject({
        id: 'eq.customer-1', telegram_chat_id: 'eq.456789',
        name: 'ကိုထူးဝေကျော်', phone: phone === 'new' ? '09222222222' : '09111111456',
        ...(choice === 'new' ? { address: 'New street', bus_stop: 'New stop' } : location),
      })
    })
  }

  test('explicit new contacts reach profile sync and a sync failure never repeats the booking', async () => {
    const state = makeState(completeFields)
    const deps = makeDeps(state)
    let saved: TelegramBookingFields | undefined
    deps.saveProfile = async (_, __, fields) => { saved = fields; throw new Error('sync failed') }
    await processTelegramUpdate({ update_id: 120, message: { chat: { id: 456789 }, text: 'နာမည် ကိုသစ် 09222222222' } }, deps)
    await processTelegramUpdate(callbackUpdate(121), deps)
    await processTelegramUpdate(callbackUpdate(122), deps)
    expect(saved).toMatchObject({ customer_name: 'ကိုသစ်', phone: '09222222222' })
    expect(state.bookingCreates).toBe(1)
    expect(state.errors).toContain('Customer profile sync failed')
  })
  test('synthetic flow: /start greets, greeting gets AI reply, booking enters collection', async () => {
    const state = makeState()
    const deps = makeDeps(state)

    const started = await processTelegramUpdate(
      { update_id: 987640, message: { chat: { id: 456789 }, text: '/start' } },
      deps,
    )
    expect(started.body.status).toBe('ok')
    expect(state.replies[0]).toContain('မင်္ဂလာပါရှင်')
    expect(state.replies[0]).toContain('50,000')
    expect(state.aiReplyCalls).toBe(0)

    const greeted = await processTelegramUpdate(
      { update_id: 987641, message: { chat: { id: 456789 }, text: 'ရှိလား' } },
      deps,
    )
    expect(greeted.body.status).toBe('ok')
    expect(state.replies[1]).toBe('synthetic reply')
    expect(state.aiReplyCalls).toBe(1)

    state.intent = { intent: 'booking', service_type: '3hr standard' }
    const booking = await processTelegramUpdate(
      { update_id: 987642, message: { chat: { id: 456789 }, text: 'အကူခေါ်ချင်လို့' } },
      deps,
    )
    expect(booking.body.status).toBe('ok')
    expect(state.replies[2]).toContain('ရက်')
    expect(state.replies[2]).not.toContain('အမည်')
    expect(state.replies[2]).not.toBe('synthetic reply')
    expect(state.fields.awaiting_field).toBe('ရက်')
  })

  test('missing fields are asked in order: date, shift, township, address, bus stop, name, phone', async () => {
    const state = makeState()
    const deps = makeDeps(state)
    const steps: Array<{ intent: BookingIntent; text: string; next: string }> = [
      { intent: { intent: 'booking', service_type: '3hr standard' }, text: '3hr standard ယူမယ်', next: 'ရက်' },
      { intent: { intent: 'booking', date: '2027-01-15' }, text: 'မနက်ဖြန် လိုချင်တယ်', next: 'အချိန်ဆိုင်း' },
      { intent: { intent: 'booking', shift: 'morning' }, text: 'မနက်ဆိုင်း', next: 'မြို့နယ်' },
      { intent: { intent: 'booking', township: 'Bahan' }, text: 'ဗဟန်း', next: 'လိပ်စာ' },
      { intent: { intent: 'booking', address: '12 Bo Gyoke Road' }, text: 'ဗိုလ်ချုပ်လမ်း', next: 'အနီးဆုံးကားမှတ်တိုင်' },
      { intent: { intent: 'booking', bus_stop: 'Shwe Dagon Pagoda' }, text: 'ရွှေတိဂုံဘုရားမှတ်တိုင်', next: 'အမည်' },
      { intent: { intent: 'booking', customer_name: 'Synthetic Customer' }, text: 'သော်ဇင်အောင်', next: 'ဖုန်းနံပါတ်' },
      { intent: { intent: 'booking', phone: '09999999999' }, text: '09999999999', next: '' },
    ]

    let updateId = 987670
    for (const step of steps) {
      state.intent = step.intent
      const result = await processTelegramUpdate(
        { update_id: updateId++, message: { chat: { id: 456789 }, text: step.text } },
        deps,
      )

      expect(result.body.status).toBe('ok')
      if (step.next) {
        expect(state.fields.awaiting_field).toBe(step.next)
        expect(state.replies.at(-1)).toContain(step.next)
      }
    }

    expect(state.replies.at(-1)).toBe('synthetic confirmation')
    expect(state.fields.awaiting_field).toBeUndefined()
    expect(state.aiReplyCalls).toBe(0)
  })

  for (const sideIntent of ['inquiry', 'other'] as const) {
    test(`${sideIntent} during collection gets an AI answer and waits for Resume`, async () => {
      const state = makeState({ service_type: '3hr standard' })
      state.intent = { intent: sideIntent, date: '2027-01-15', service_type: '8hr vip' }
      const deps = makeDeps(state)

      const result = await processTelegramUpdate(
        { update_id: 987680, message: { chat: { id: 456789 }, text: 'နောက်တစ်ပတ်ထဲ ဘယ်ရက် ရလဲ' } },
        deps,
      )

      expect(result.body.status).toBe('ok')
      expect(state.aiReplyCalls).toBe(1)
      expect(state.replies[0]).toContain('synthetic reply')
      expectRecovery(state)
      expect(state.fields).toEqual({ service_type: '3hr standard' })
      await processTelegramUpdate(callbackUpdate(987681, 'BOOKING:RESUME'), deps)
      expect(state.replies[1]).toContain('ရက်')
      expect(state.fields.service_type).toBe('3hr standard')
      expect(state.fields.awaiting_field).toBe('ရက်')
      expect(state.conversationState).toBe('collecting')
    })
  }

  test('inquiry during collection still offers recovery when the AI answer fails', async () => {
    const state = makeState({ service_type: '3hr standard' })
    state.intent = { intent: 'inquiry' }
    state.failAiReply = true

    const result = await processTelegramUpdate(
      { update_id: 987681, message: { chat: { id: 456789 }, text: 'နောက်တစ်ပတ်ထဲ ဘယ်ရက် ရလဲ' } },
      makeDeps(state),
    )

    expect(result.body.status).toBe('ok')
    expectRecovery(state)
    expect(state.replies[0]).not.toContain('synthetic reply')
    expect(state.fields).toEqual({ service_type: '3hr standard' })
    expect(state.conversationState).toBe('collecting')
    expect(state.errors).toContain('synthetic reply failure')
  })

  test('a side question while the name is being asked is not stored as the name', async () => {
    const fields = { ...completeFields }
    delete fields.customer_name
    delete fields.phone
    fields.awaiting_field = 'အမည်'
    const state = makeState(fields)
    state.intent = { intent: 'inquiry' }

    const result = await processTelegramUpdate(
      { update_id: 987682, message: { chat: { id: 456789 }, text: 'နောက်တစ်ပတ်ထဲ ဘယ်ရက် ရလဲ? ပြန်ဆက်သွယ်ရင် 09123456789 ကို ခေါ်ပေးပါ' } },
      makeDeps(state),
    )

    expect(result.body.status).toBe('ok')
    expect(state.fields.customer_name).toBeUndefined()
    expect(state.fields.phone).toBeUndefined()
    expect(state.fields.awaiting_field).toBe('အမည်')
    expect(state.replies[0]).toContain('synthetic reply')
    expectRecovery(state)
    expect(state.bookingCreates).toBe(0)
  })

  test('new text after completed conversation starts a fresh request', async () => {
    const state = makeState(completeFields)
    state.bookingId = 'booking-old'
    state.conversationState = 'completed'
    const deps = makeDeps(state)
    const originalFind = deps.findServiceRequest
    deps.findServiceRequest = async (chatId, includeClosed) => {
      if (includeClosed) return originalFind(chatId, includeClosed)
      return null
    }
    deps.createServiceRequest = async () => {
      state.requests += 1
      state.fields = {}
      state.bookingId = null
      state.conversationState = 'new'
      return { id: `request-${state.requests}`, ai_reply_count: 0, collected_fields_json: {} }
    }
    state.intent = null

    const result = await processTelegramUpdate(
      { update_id: 987639, message: { chat: { id: 456789 }, text: 'စျေးနှုန်း သိချင်ပါတယ်' } },
      deps,
    )

    expect(result.body.status).toBe('ok')
    expect(state.requests).toBe(2)
    expect(state.replies[0]).toBe('synthetic reply')
    expect(state.bookingId).toBeNull()
  })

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

  test('valid complete booking fields show buttons without calling AI extraction', async () => {
    const state = makeState(completeFields)
    state.failIntentExtraction = true
    const result = await processTelegramUpdate(
      { update_id: 987653, message: { chat: { id: 456789 }, text: 'အချက်အလက်အပြည့်ပါ' } },
      makeDeps(state),
    )

    expect(result.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(0)
    expect(state.replies[0]).toBe('synthetic confirmation')
    expect(state.replyMarkups[0]?.inline_keyboard[0]?.map((button) => button.text)).toEqual([
      'အတည်ပြုပါတယ်',
      'ပြင်ချင်ပါတယ်',
    ])
  })

  test('name and phone text fills fields, shows buttons, then confirms one booking', async () => {
    const fields = { ...completeFields }
    delete fields.customer_name
    delete fields.phone
    fields.awaiting_field = 'customer_name'
    const state = makeState(fields)
    const deps = makeDeps(state)

    const collected = await processTelegramUpdate(
      {
        update_id: 987649,
        message: { chat: { id: 456789 }, text: 'မောင်မောင် 09 123 456 789' },
      },
      deps,
    )

    expect(collected.body.status).toBe('ok')
    expect(state.fields.customer_name).toBe('မောင်မောင်')
    expect(state.fields.phone).toBe('09123456789')
    expect(state.replyMarkups[0]?.inline_keyboard[0]?.[0]?.callback_data).toBe('TG_BOOKING_CONFIRM')

    const confirmed = await processTelegramUpdate(callbackUpdate(987648), deps)
    expect(confirmed.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(1)
    expect(state.bookingId).toBe('booking-1')
  })

  test('Telegram defers details until selection; Messenger still shows the shared instructions once', () => {
    const details = {
      name: 'Synthetic Customer', date: '2027-01-15', teamSize: 1, township: 'Bahan',
      busStop: 'Test stop', address: 'Test address', servicePrice: 50000,
    }
    const messenger = TEMPLATES.confirmCard({ ...details, service: 'Standard', total: 50000, shift: 'morning' })
    const telegram = buildTelegramConfirmationText({
      ...details, serviceName: 'Standard', totalPrice: 50000, shift: 'morning',
      showPaymentInfo: needsTelegramPayment({ packageId: 'none', addonsTotal: 0 }),
    })
    expect(telegram).not.toContain('MMQR')
    expect(telegram).toContain('🚏 ကားမှတ်တိုင်: Test stop')
    expect(buildTelegramConfirmationText({ ...details, serviceName: 'Standard', totalPrice: 50000, shift: 'morning',
      busStop: '', showPaymentInfo: false })).toContain('📍 မြေပုံ Pin မှတ်သားပြီး')
    expect(messenger.split(PAYMENT_INFO_LINES.join('\n')).length).toBe(2)
    for (const label of ['MMQR', 'KBZ Bank', 'CB Bank', 'AYA Bank', 'ကြိုတင်ငွေချေမှ']) {
      expect(messenger.includes(label), label).toBe(true)
      expect(telegram.includes(label), label).toBe(false)
    }
    expect(needsTelegramPayment({ packageId: 'pkg', addonsTotal: 12000 })).toBe(true)
    const prepaid = buildTelegramConfirmationText({
      ...details, serviceName: 'Standard', totalPrice: 50000, shift: 'morning',
      packageLabel: 'Package 1/10', showPaymentInfo: needsTelegramPayment({ packageId: 'pkg', addonsTotal: 0 }),
    })
    expect(prepaid.includes('MMQR')).toBe(false)
  })

  test('confirm callback creates exactly one booking and sets completed state', async () => {
    const state = makeState(completeFields)
    const deps = makeDeps(state)
    const result = await processTelegramUpdate(callbackUpdate(987650), deps)

    expect(result.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(1)
    expect(state.bookingId).toBe('booking-1')
    expect(state.conversationState).toBe('completed')
    expect(state.replies[0]).toContain('MA-20270115-001')
    expect(state.replyMarkups[0]?.inline_keyboard.flat().map(b => b.text)).toEqual(['MMQR', 'KBZ', 'CB', 'AYA', 'Cash'])
    expect(state.records[1]?.related_booking_id).toBe('booking-1')
  })

  test('payment buttons and media bypass AI, deduplicate and preserve the active request', async () => {
    const state = makeState({ service_type: '8hr vip' })
    const deps = makeDeps(state)
    const handled: string[] = []
    deps.choosePayment = async (_, data) => ({ text: data })
    deps.receiveSlip = async (_, message) => {
      handled.push(message.document?.file_id ?? message.photo![0].file_id)
      return message.document ? null : { text: 'received', relatedBookingId: 'booking-1' }
    }
    await processTelegramUpdate(callbackUpdate(130, 'TG_PAY|CB|booking-1'), deps)
    const photo = { update_id: 131, message: { chat: { id: 456789 }, photo: [{ file_id: 'a', width: 4, height: 4 }] } }
    await processTelegramUpdate(photo, deps)
    await processTelegramUpdate(photo, deps)
    await processTelegramUpdate({ update_id: 132, message: { chat: { id: 456789 }, document: { file_id: 'b' } } }, deps)
    expect(handled).toEqual(['a', 'b'])
    expect(state.replies).toEqual(['TG_PAY|CB|booking-1', 'received', expect.stringContaining('(text)')])
    expect(state.fields).toEqual({ service_type: '8hr vip' })
    expect(state.extractCalls + state.aiReplyCalls).toBe(0)
  })

  test('duplicate confirm callback does not create another booking', async () => {
    const state = makeState(completeFields)
    const deps = makeDeps(state)
    await processTelegramUpdate(callbackUpdate(987651), deps)
    const second = await processTelegramUpdate(callbackUpdate(987652), deps)

    expect(second.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(1)
    expect(state.bookingId).toBe('booking-1')
    expect(state.replies[1]).toContain('Booking ရှိပြီးသား')
  })

  test('text confirmation is accepted as a fallback', async () => {
    const state = makeState(completeFields)
    const result = await processTelegramUpdate(
      {
        update_id: 987652,
        message: { chat: { id: 456789 }, text: 'ဟုတ်ပါတယ်' },
      },
      makeDeps(state),
    )

    expect(result.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(1)
    expect(state.bookingId).toBe('booking-1')
    expect(state.conversationState).toBe('completed')
    expect(state.replyMarkups[0]?.inline_keyboard.flat().map(b => b.text)).toEqual(['MMQR', 'KBZ', 'CB', 'AYA', 'Cash'])
  })

  test('incomplete fields do not create a booking', async () => {
    const state = makeState({ service_type: '3hr standard', date: '2027-01-15' })
    const result = await processTelegramUpdate(callbackUpdate(987653), makeDeps(state))

    expect(result.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(0)
    expect(state.bookingId).toBeNull()
    expect(state.replies[0]).toContain('အချိန်ဆိုင်း')
    expect(state.replies[0]).toContain('အမည်')
  })

  test('unknown callback data does not create a booking', async () => {
    const state = makeState(completeFields)
    const result = await processTelegramUpdate(callbackUpdate(987654, 'TG_BOOKING_CONFIRM|tampered'), makeDeps(state))

    expect(result.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(0)
    expect(state.replies[0]).toContain('မမှန်ကန်တော့ပါ')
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

  test('non-text updates still get a reply with service buttons', async () => {
    const state = makeState()
    const result = await processTelegramUpdate(
      { update_id: 987656, message: { message_id: 125, chat: { id: 456789 } } },
      makeDeps(state)
    )

    expect(result.status).toBe(200)
    expect(result.body.status).toBe('ok')
    expect(state.replies).toHaveLength(1)
    expect(state.replies[0]).toContain('စာသား')
    expect(state.replyMarkups[0]?.inline_keyboard.flat().length).toBeGreaterThan(0)
    expect(state.typingCalls).toBe(1)
  })

  test('AI quota down: every message still gets a reply and keyword booking completes', async () => {
    const state = makeState()
    state.failIntentExtraction = true
    state.failAiReply = true
    const deps = makeDeps(state)
    let updateId = 987700
    const send = (text: string) =>
      processTelegramUpdate({ update_id: updateId++, message: { chat: { id: 456789 }, text } }, deps)

    // Chitchat with the AI fully down — still answered, never silent.
    const chitchat = await send('နေကောင်းလား')
    expect(chitchat.body.status).toBe('ok')
    expect(state.replies.at(-1)).toContain('ဝန်ဆောင်မှု')

    // Booking request captured by keywords only.
    await send('8hr vip ယူချင်တယ်')
    expect(state.fields.service_type).toBe('8hr vip')
    expect(state.replies.at(-1)).toContain('ရက်')

    await send('မနက်ဖြန်')
    expect(state.fields.date).toBeTruthy()
    expect(state.replies.at(-1)).toContain('အချိန်ဆိုင်း')

    await send('မနက်ဆိုင်း')
    expect(state.fields.shift).toBe('morning')
    expect(state.replies.at(-1)).toContain('မြို့နယ်')

    await send('ဗဟန်း')
    expect(state.fields.township).toBe('ဗဟန်း')
    expect(state.replies.at(-1)).toContain('လိပ်စာ')

    await send('ဗိုလ်ချုပ်လမ်း 12')
    expect(state.fields.address).toBeTruthy()
    expect(state.replies.at(-1)).toContain('အနီးဆုံးကားမှတ်တိုင်')

    await send('ရွှေတိဂုံဘုရားမှတ်တိုင်')
    expect(state.fields.bus_stop).toBeTruthy()
    expect(state.replies.at(-1)).toContain('အမည်')

    await send('သော်ဇင်အောင်')
    expect(state.fields.customer_name).toBe('သော်ဇင်အောင်')
    expect(state.replies.at(-1)).toContain('ဖုန်းနံပါတ်')

    await send('09123456789')
    expect(state.fields.phone).toBe('09123456789')
    expect(state.replies.at(-1)).toBe('synthetic confirmation')
    expect(state.replyMarkups.at(-1)?.inline_keyboard[0]?.[0]?.callback_data).toBe('TG_BOOKING_CONFIRM')

    // Buttons still work while the AI is down.
    const confirmed = await processTelegramUpdate(callbackUpdate(updateId++), deps)
    expect(confirmed.body.status).toBe('ok')
    expect(state.bookingCreates).toBe(1)
    expect(state.replies.at(-1)).toContain('MA-')
    expect(state.typingCalls).toBeGreaterThan(0)
  })

  test('typed booking dates accept Myanmar digits, English months and day/month', () => {
    for (const text of ['30 ရက်', '30 ရက်နေ့', '၃၀ ရက်', 'December 30', '30/12']) {
      expect(extractKeywordFields(text, { today: '2026-12-26' }).date, text).toBe('2026-12-30')
    }
    expect(extractKeywordFields('28 ရက်', { today: '2026-02-28' }).date).toBe('2026-02-28')
    expect(extractKeywordFields('၂၉ ရက်', { today: '2028-01-31' }).date).toBe('2028-02-29')
    expect(extractKeywordFields('30 ရက် ရလား?', { today: '2026-12-26' }).date).toBeUndefined()
  })

  for (const mode of ['inquiry', 'booking', 'AI down'] as const) {
    test(`typed date question advances to shift with availability notice (${mode})`, async () => {
      mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-26T05:00:00Z') })
      try {
        const state = makeState({ service_type: '3hr standard', awaiting_field: 'ရက်' })
        if (mode === 'AI down') state.failIntentExtraction = true
        else if (mode === 'booking') state.intent = { intent: mode, date: '2026-12-30', shift: 'noon' }
        else state.intent = { intent: mode }
        await processTelegramUpdate(
          { update_id: 987724, message: { chat: { id: 456789 }, text: '31 ရက်နေ့ ရလား' } }, makeDeps(state),
        )
        expect(state.fields).toMatchObject({ date: '2026-12-31', awaiting_field: 'အချိန်ဆိုင်း' })
        expect(state.replies).toEqual([
          'ဟုတ်ကဲ့ရှင့်၊ 31 December 2026 (Thursday) မှတ်ထားပေးပါမယ်ရှင်။ ' +
          'ဝန်ထမ်း ရှိ/မရှိကို အတည်ပြုချိန်မှာ ကျွန်မ စစ်ပေးပါမယ်ရှင်။ ဘယ်အချိန်ဆိုင်း လိုချင်တာလဲရှင်?',
        ])
        expect(state.replyMarkups[0]?.inline_keyboard.flat().map(b => b.callback_data)).toEqual([
          'TG_FIELD|shift|morning', 'TG_FIELD|shift|noon',
        ])
        expect(state.aiReplyCalls).toBe(0)
        expect(state.bookingCreates).toBe(0)
      } finally {
        mock.timers.reset()
      }
    })
  }

  test('date questions capture only a valid typed date and only while awaiting it', () => {
    const options = { today: '2026-12-26', awaiting: 'date' }
    expect(extractKeywordFields('၃၁ ရက်နေ့ မနက်ဆိုင်း ရလား?', options)).toEqual({ date: '2026-12-31' })
    expect(extractKeywordFields('31/02 ရလား', options)).toEqual({})
    expect(extractKeywordFields('ဘယ်ရက် ရလဲ', options)).toEqual({})
    expect(extractKeywordFields('31 ရက်နေ့ ရလား', { ...options, awaiting: 'shift' })).toEqual({})
  })

  test('a price inquiry without a date still gets a fallback answer and recovery buttons', async () => {
    const state = makeState({ service_type: '3hr standard', awaiting_field: 'ရက်' })
    state.failIntentExtraction = true
    await processTelegramUpdate(
      { update_id: 987725, message: { chat: { id: 456789 }, text: 'စျေးဘယ်လောက်လဲ' } }, makeDeps(state),
    )
    expect(state.replies[0]).toContain('50,000')
    expectRecovery(state)
    expect(state.fields.date).toBeUndefined()
    expect(state.fields.awaiting_field).toBe('ရက်')
  })

  test('day/month stays separate from a township and does not replace a date during address collection', () => {
    const today = '2026-12-26'
    expect(extractKeywordFields('30/12၊ ဗဟန်း', { today, awaiting: 'date' })).toEqual({
      date: '2026-12-30', township: 'ဗဟန်း',
    })
    expect(extractKeywordFields('အမှတ် 30/12 ဗိုလ်ချုပ်လမ်း', { today, awaiting: 'address' })).toEqual({
      address: 'အမှတ် 30/12 ဗိုလ်ချုပ်လမ်း',
    })
  })

  test('typed date with AI down confirms the full date and continues to shift and township', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-26T05:00:00Z') })
    try {
      const state = makeState({ service_type: '3hr standard', awaiting_field: 'ရက်' })
      state.failIntentExtraction = true
      const deps = makeDeps(state)
      await processTelegramUpdate(
        { update_id: 987720, message: { chat: { id: 456789 }, text: '30 ရက်နေ့လိုချင်တာ' } }, deps,
      )
      expect(state.fields.date).toBe('2026-12-30')
      expect(state.replies[0]).toContain('ဟုတ်ကဲ့ရှင့်၊ 30 December 2026 (Wednesday) မှတ်ထားပေးပါမယ်ရှင်။')
      expect(state.replyMarkups[0]?.inline_keyboard.flat().map(b => b.callback_data)).toContain('TG_FIELD|shift|noon')
      await processTelegramUpdate(callbackUpdate(987721, 'TG_FIELD|shift|noon'), deps)
      expect(state.fields).toMatchObject({ date: '2026-12-30', shift: 'noon', awaiting_field: 'မြို့နယ်' })
    } finally {
      mock.timers.reset()
    }
  })

  test('day-only replies roll into January based on Yangon time even when AI misses the date', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-29T18:00:00Z') })
    try {
      const state = makeState({ service_type: '3hr standard', awaiting_field: 'ရက်' })
      state.intent = { intent: 'booking' }
      await processTelegramUpdate(
        { update_id: 987722, message: { chat: { id: 456789 }, text: '5 ရက်' } }, makeDeps(state),
      )
      expect(state.fields).toMatchObject({ date: '2027-01-05', awaiting_field: 'အချိန်ဆိုင်း' })
      expect(state.replies[0]).toContain('5 January 2027 (Tuesday)')
      expect(extractKeywordFields('29 ရက်').date).toBe('2027-01-29')
    } finally {
      mock.timers.reset()
    }
  })

  test('past, impossible and ambiguous dates keep the date question and buttons', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-26T05:00:00Z') })
    try {
      for (const text of ['25/12', 'December 25', '2026-12-25', '31/02', '0 ရက်', '32 ရက်', '29 ရက်၊ 30 ရက်']) {
        const state = makeState({ service_type: '3hr standard', awaiting_field: 'ရက်' })
        if (text === '31/02') state.intent = { intent: 'booking', date: '2027-03-03' }
        await processTelegramUpdate({ update_id: 987723, message: { chat: { id: 456789 }, text } }, makeDeps(state))
        expect(state.fields.date, text).toBeUndefined()
        expect(state.fields.awaiting_field).toBe('ရက်')
        expect(state.replies[0]).toContain('ဘယ်ရက် လိုချင်တာလဲရှင်?')
        expect(state.replyMarkups[0]?.inline_keyboard.flat()).toHaveLength(3)
      }
    } finally {
      mock.timers.reset()
    }
  })

  test('field buttons capture service, date and shift with validation', async () => {
    const state = makeState()
    state.intent = { intent: 'booking' }
    const deps = makeDeps(state)

    const started = await processTelegramUpdate(
      { update_id: 987710, message: { chat: { id: 456789 }, text: 'အကူခေါ်ချင်တယ်' } },
      deps,
    )
    expect(started.body.status).toBe('ok')
    const serviceButtons = state.replyMarkups.at(-1)?.inline_keyboard.flat() ?? []
    expect(serviceButtons.map((b) => b.callback_data)).toContain('TG_FIELD|service|8hr vip')
    expect(serviceButtons).toHaveLength(4)

    const pickService = await processTelegramUpdate(
      { update_id: 987711, callback_query: { id: 'cb1', data: 'TG_FIELD|service|8hr vip', from: { id: 456789 }, message: { chat: { id: 456789 } } } },
      deps,
    )
    expect(pickService.body.status).toBe('ok')
    expect(state.fields.service_type).toBe('8hr vip')
    expect(state.replies.at(-1)).toContain('ရက်')
    expect(state.callbackAnswers).toContain('မှတ်ထားပေးပါပြီရှင်')

    const pickDate = await processTelegramUpdate(
      { update_id: 987712, callback_query: { id: 'cb2', data: 'TG_FIELD|date|tomorrow', from: { id: 456789 }, message: { chat: { id: 456789 } } } },
      deps,
    )
    expect(pickDate.body.status).toBe('ok')
    expect(state.fields.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(state.replies.at(-1)).toContain('အချိန်ဆိုင်း')

    const pickShift = await processTelegramUpdate(
      { update_id: 987713, callback_query: { id: 'cb3', data: 'TG_FIELD|shift|noon', from: { id: 456789 }, message: { chat: { id: 456789 } } } },
      deps,
    )
    expect(pickShift.body.status).toBe('ok')
    expect(state.fields.shift).toBe('noon')
    expect(state.replies.at(-1)).toContain('မြို့နယ်')

    // Tampered / unknown field payloads are rejected and nothing is stored.
    const tampered = await processTelegramUpdate(
      { update_id: 987714, callback_query: { id: 'cb4', data: 'TG_FIELD|service|free-vip', from: { id: 456789 }, message: { chat: { id: 456789 } } } },
      deps,
    )
    expect(tampered.body.status).toBe('ok')
    expect(state.fields.service_type).toBe('8hr vip')
    expect(state.replies.at(-1)).toContain('မမှန်ကန်တော့ပါ')

    // A different user cannot drive this chat's buttons.
    const stranger = await processTelegramUpdate(
      { update_id: 987715, callback_query: { id: 'cb5', data: 'TG_FIELD|shift|morning', from: { id: 111 }, message: { chat: { id: 456789 } } } },
      deps,
    )
    expect(stranger.body.status).toBe('ok')
    expect(state.fields.shift).toBe('noon')
    expect(state.callbackAnswers.at(-1)).toContain('ခွင့် မရှိပါ')
  })
})
