import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'
import type { BusStop } from '@/lib/bus-stops'
import type { TelegramUpdate, TelegramWebhookDependencies } from '@/lib/telegram-webhook'
import type { TelegramInlineKeyboardMarkup, TelegramReplyMarkup } from '@/lib/telegram'
import { validMyanmarCoordinates } from '@/lib/location-coordinates'
import { bookingArea, bookingLocation, messengerLocationReplies } from '@/lib/location-prompt'
import { bookingDirections } from '@/lib/osm-directions'

// Configure synthetic clients before loading server modules. All HTTP is intercepted.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic'
process.env.TELEGRAM_BOT_TOKEN = 'synthetic'
process.env.NEXT_PUBLIC_APP_URL = 'https://booking.example.invalid'
// The shared AI client captures fetch during module loading. Forward to the
// current test's mock, including when Messenger runs later in this worker.
process.env.XPIKI_BASE_URL = 'https://model.example.invalid'
process.env.XPIKI_API_KEY = 'synthetic'
const originalFetch = global.fetch
global.fetch = (input, init) => global.fetch(input, init)
const { POST } = require('../app/api/location/pin-confirm/route') as typeof import('../app/api/location/pin-confirm/route')
const { GET } = require('../app/api/location/nearby/route') as typeof import('../app/api/location/nearby/route')
const { GET: search } = require('../app/api/location/search/route') as typeof import('../app/api/location/search/route')
const { processTelegramUpdate } = require('../lib/telegram-webhook') as typeof import('../lib/telegram-webhook')
const { createBooking } = require('../lib/booking-engine') as typeof import('../lib/booking-engine')
global.fetch = originalFetch

const stop: BusStop = { id: randomUUID(), name_my: 'အနီးဆုံးဘတ်စ်ကားမှတ်တိုင်ရှည်ကြီး', name_en: 'Market',
  branch: 'mandalay', township: 'Amarapura', is_active: true, is_featured: true, osm_id: 123,
  lat: 21.86, lng: 96.09, source: 'osm', sort_order: 1 }
const initial = { service_type: '3hr standard', date: '2027-01-15', shift: 'morning', township: 'အမရပူရ' }
type Fields = Record<string, unknown>

test.afterEach(() => mock.restoreAll())

test('Myanmar GPS guard accepts Yangon, Mandalay and inclusive edges but rejects VPN locations', () => {
  for (const [lat, lng] of [[16.82, 96.13], [21.96, 96.09], [9.5, 92], [28.6, 101.3]]) {
    expect(validMyanmarCoordinates(lat, lng)).toBe(true)
  }
  for (const [lat, lng] of [[1.35, 103.82], [37.77, -122.42], [16, 91.99], [16, 101.31], [9.49, 96], [28.61, 96], [NaN, 96]]) {
    expect(validMyanmarCoordinates(lat, lng)).toBe(false)
  }
})

test('stop search ranks local matches first, then branch hubs, and caps results at eight', async () => {
  const filters: URLSearchParams[] = []
  mock.method(global, 'fetch', async (input: RequestInfo | URL) => {
    const params = new URL(input instanceof Request ? input.url : String(input)).searchParams
    filters.push(params)
    const local = params.get('township') === 'eq.Kamayut'
    const count = local ? 2 : Number(params.get('limit'))
    return Response.json(Array.from({ length: count }, (_, i) => ({ id: `${local ? 'local' : 'hub'}-${i}` })))
  })
  const get = (params: string) => search(new NextRequest(`http://localhost/api/location/search?${params}`))
  expect((await get('branch=invalid&q=market')).status).toBe(400)
  expect((await get('branch=yangon&q=%20')).status).toBe(400)
  expect(filters).toHaveLength(0)
  const { stops } = await (await get('branch=yangon&q=HleDan&township=Kamayut')).json()
  expect(stops.map((s: { id: string }) => s.id)).toEqual(['local-0', 'local-1', 'hub-0', 'hub-1', 'hub-2', 'hub-3', 'hub-4', 'hub-5'])
  expect(filters.map(p => p.get('township'))).toEqual(['eq.Kamayut', 'neq.Kamayut'])
  expect(filters.map(p => p.get('limit'))).toEqual(['8', '6'])
  for (const params of filters) {
    expect(Object.fromEntries(params)).toMatchObject({ branch: 'eq.yangon', is_active: 'eq.true',
      select: 'id,name_my,name_en,township,lat,lng,source', order: 'route_count.desc,id.asc',
      or: '(name_my.ilike."%HleDan%",name_en.ilike."%HleDan%")' })
  }
  await get('branch=mandalay&q=ဈေး')
  expect(filters).toHaveLength(3)
  expect(filters[2].has('township')).toBe(false)
  expect(filters[2].get('branch')).toBe('eq.mandalay')
  expect(filters[2].get('or')).toContain('ဈေး')
})

test('Messenger labels fit 20 UTF-16 units and leave room for both location choices', () => {
  const options = messengerLocationReplies([stop, { ...stop, name_my: '🚏'.repeat(15) },
    { ...stop, name_my: 'A very long English bus stop name' }, ...Array(7).fill(stop)])
  expect(options).toHaveLength(8)
  for (const option of options) expect(option.title.length).toBeLessThanOrEqual(20)
  expect(options.slice(-2).map(o => o.payload)).toEqual(['BUSSTOP:PIN', 'BUSSTOP:MANUAL'])
  expect(bookingArea(initial)).toEqual({ branch: 'mandalay', township: 'Amarapura' })
  expect(bookingArea({ township: 'ဗဟန်းမြို့နယ်' }).township).toBe('Bahan')
})

function telegram() {
  const state = { fields: { ...initial, township: undefined } as Fields, replies: [] as string[],
    markup: undefined as TelegramInlineKeyboardMarkup | undefined, keyboards: [] as (TelegramReplyMarkup | undefined)[], calls: 0, errors: [] as string[] }
  let id = 0
  const deps: TelegramWebhookDependencies = {
    findExternalMessage: async () => false, insertExternalMessage: async () => ({}), logMessage: async () => ({}),
    findServiceRequest: async () => ({ id: 'request', ai_reply_count: id, conversation_state: 'collecting', collected_fields_json: state.fields }),
    createServiceRequest: async () => null, loadConversationHistory: async () => [],
    updateServiceRequest: async (_, update) => { state.fields = update.collected_fields_json as Fields; return {} },
    claimBookingConfirmation: async () => false,
    extractIntent: async () => { state.calls++; return { intent: 'booking', township: initial.township } },
    generateReply: async () => { throw Error('Unexpected AI call') },
    sendReply: async (_, text, markup) => {
      state.replies.push(text)
      state.keyboards.push(markup)
      state.markup = markup && 'inline_keyboard' in markup ? markup : undefined
    },
    logError: async message => { state.errors.push(message) },
    featuredStops: async (branch, township, limit) => branch === stop.branch && township === stop.township && limit === 6 ? [stop] : [],
    findStop: async (key, branch, township) => key === stop.id && branch === stop.branch && township === stop.township ? stop : null,
  }
  const send = async (update: TelegramUpdate) => {
    expect((await processTelegramUpdate({ ...update, update_id: ++id }, deps)).body.status).toBe('ok')
    expect(state.errors).toEqual([])
  }
  const chat = { id: 123 }
  return { state, text: (text: string) => send({ message: { chat, text } }),
    action: (data: string) => send({ callback_query: { from: chat, data, message: { chat } } }),
    tap: (value: string) => send({ callback_query: { from: chat, data: `BUSSTOP:${value}`, message: { chat } } }),
    share: (latitude: number, longitude: number) => send({ message: { chat, location: { latitude, longitude } } }) }
}

for (const edit of ['ကားမှတ်တိုင်ပြင်ချင်တာပါ', 'BOOKING:EDIT_LOCATION', 'change pin']) {
  test(`Telegram confirmation edit: ${edit} reopens the local picker, greeting and Resume preserve the address`, async () => {
    const { state, action, text } = telegram()
    const old = randomUUID()
    state.fields = { ...initial, address: '12 Main Street', phone: '09123456789', customer_name: 'Su Su',
      location_source: 'bus_stop', bus_stop: 'Old', bus_stop_id: 'old', bus_stop_name: 'Old', location_lat: 21.9, location_lng: 96.1, pin_session_id: old }
    await action('TG_BOOKING_EDIT')
    expect(state.markup?.inline_keyboard.flat()).toContainEqual({ text: '📍 ကားမှတ်တိုင် / မြေပုံပြင်မည်', callback_data: 'BOOKING:EDIT_LOCATION' })
    if (edit.startsWith('BOOKING:')) await action(edit)
    else await text(edit)
    const checkPicker = () => {
      expect(state.keyboards.at(-2)).toMatchObject({ keyboard: [[{ request_location: true }]] })
      expect(state.fields.pin_session_id).toBeTruthy()
      expect(state.fields.pin_session_id).not.toBe(old)
      expect(state.markup?.inline_keyboard.flat()).toEqual([
        { text: stop.name_my, callback_data: `BUSSTOP:${stop.id}` },
        { text: '📍 မြေပုံ Pin ချမည်', url: `https://booking.example.invalid/map/pin?session=${state.fields.pin_session_id}` },
        { text: '✍️ ကိုယ်တိုင်ရိုက်ထည့်မည်', callback_data: 'BUSSTOP:MANUAL' },
      ])
      expect(state.fields).toMatchObject({ ...initial, address: '12 Main Street', awaiting_field: 'အနီးဆုံးကားမှတ်တိုင်' })
      for (const key of ['bus_stop', 'bus_stop_id', 'bus_stop_name', 'location_lat', 'location_lng', 'location_source']) expect(state.fields[key]).toBeUndefined()
    }
    checkPicker()
    const before = structuredClone(state.fields)
    await text('Hi')
    expect(state.fields).toEqual(before)
    expect(state.markup?.inline_keyboard.flat().map(b => b.callback_data)).toEqual(['BOOKING:RESUME', 'BOOKING:RESTART'])
    await action('BOOKING:RESUME')
    checkPicker()
    expect(state.calls).toBe(0)
  })
}

test('Telegram township prompt, scoped stop callback, stale button and next address question', async () => {
  const { state, text, tap } = telegram()
  await text(initial.township)
  const buttons = state.markup?.inline_keyboard.flat()
  expect(buttons?.[0].callback_data).toBe(`BUSSTOP:${stop.id}`)
  expect(buttons?.[1].url).toBe(`https://booking.example.invalid/map/pin?session=${state.fields.pin_session_id}`)
  expect(buttons?.[2].callback_data).toBe('BUSSTOP:MANUAL')
  await tap(randomUUID())
  expect(state.fields.location_source).toBeUndefined()
  await tap(stop.id)
  expect(state.keyboards.at(-1)).toEqual({ remove_keyboard: true })
  await tap('MANUAL')
  expect(state.fields).toMatchObject({ bus_stop_id: stop.id, bus_stop_name: stop.name_my, location_lat: stop.lat,
    location_lng: stop.lng, location_source: 'bus_stop', awaiting_field: 'လိပ်စာ' })
  expect(state.fields.pin_session_id).toBeUndefined()
  expect(state.calls).toBe(1)
})

test('Telegram native coordinates bypass AI, reject invalid pins and work without a stop', async () => {
  const { state, text, share } = telegram()
  await text(initial.township)
  expect(state.keyboards.at(-2)).toEqual({ keyboard: [[{ text: '📍 လက်ရှိတည်နေရာ ပို့မည်', request_location: true }]],
    resize_keyboard: true, one_time_keyboard: true })
  expect(state.markup?.inline_keyboard.flat().some(button => button.url?.includes('/map/pin'))).toBe(true)
  await share(0, 0)
  expect(state.fields.pin_session_id).toBeTruthy()
  await share(21.87, 96.11)
  expect(state.keyboards.at(-1)).toEqual({ remove_keyboard: true })
  expect(state.fields).toMatchObject({ location_lat: 21.87, location_lng: 96.11, location_source: 'pin_drop', awaiting_field: 'လိပ်စာ' })
  expect(state.fields.pin_session_id).toBeUndefined()
  expect(state.calls).toBe(1)
})

test('Telegram manual choice consumes the map link and saves free text', async () => {
  const { state, text, tap } = telegram()
  await text(initial.township)
  await tap('MANUAL')
  expect(state.fields.pin_session_id).toBeUndefined()
  await text('ဈေးရှေ့')
  expect(state.fields).toMatchObject({ bus_stop_name: 'ဈေးရှေ့', location_source: 'text_only', awaiting_field: 'လိပ်စာ' })
  expect(state.calls).toBe(1)
})

function pinFixture(channel = 'telegram') {
  const sessionId = randomUUID()
  const row = { id: 'request', source_channel: channel, reply_channel_user_id: '123', ai_reply_count: 4,
    updated_at: new Date().toISOString(), collected_fields_json: { ...initial, pin_session_id: sessionId, pin_expires_at: Date.now() + 60000 } as Fields }
  const sent: Fields[] = []
  const writes: Fields[] = []
  const filters: URLSearchParams[] = []
  mock.method(global, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (['api.telegram.org', 'graph.facebook.com'].includes(url.hostname)) {
      sent.push(JSON.parse(String(init?.body)))
      return Response.json({ ok: true })
    }
    filters.push(url.searchParams)
    if (url.pathname.endsWith('/bus_stops')) return Response.json([{ ...stop, lat: 21.96, id: randomUUID() }, stop])
    if (!url.pathname.endsWith('/service_requests')) throw Error('Unexpected request')
    if (url.searchParams.get('collected_fields_json->>pin_session_id') !== `eq.${row.collected_fields_json.pin_session_id}`) return Response.json([])
    if (init?.method === 'PATCH') {
      const update = JSON.parse(String(init.body))
      writes.push(update)
      Object.assign(row, update)
      return Response.json({ id: row.id })
    }
    return Response.json([row])
  })
  const post = (values: Fields) => POST(new NextRequest('http://localhost/api/location/pin-confirm', {
    method: 'POST', body: JSON.stringify({ sessionId, lat: 21.861, lng: 96.091, ...values }),
  }))
  return { row, sent, post, writes, filters }
}

test('nearby filters active OSM stops and returns the closest distance in metres', async () => {
  const { filters } = pinFixture()
  const response = await GET(new NextRequest('http://localhost/api/location/nearby?branch=mandalay&lat=21.861&lng=96.09'))
  expect((await response.json()).stop).toMatchObject({ id: stop.id, distance_m: 111 })
  expect(Object.fromEntries(filters[0])).toMatchObject({ source: 'eq.osm', is_active: 'eq.true', branch: 'eq.mandalay' })
})

test('Yangon nearby includes YRTA and legacy OSM stops', async () => {
  const { filters } = pinFixture()
  const response = await GET(new NextRequest('http://localhost/api/location/nearby?branch=yangon&lat=16.81&lng=96.15'))
  expect(response.status).toBe(200)
  expect(Object.fromEntries(filters[0])).toMatchObject({ source: 'in.(yrta,osm)', is_active: 'eq.true', branch: 'eq.yangon' })
})

test('pin-confirm rejects invalid coordinates and expired links without sending', async () => {
  const { post, sent, row, writes } = pinFixture()
  for (const values of [{ lat: 30 }, { lng: 0 }, { lat: '21.88' }, { lng: null }, { sessionId: 'invalid' }]) {
    expect((await post(values)).status).toBe(400)
  }
  row.collected_fields_json.pin_expires_at = Date.now() - 1
  expect((await post({})).status).toBe(409)
  expect(writes).toEqual([])
  expect(sent).toEqual([])
})

for (const channel of ['messenger', 'telegram']) test(`${channel} pin-confirm consumes the active link once and resumes collection`, async () => {
  const { row, post, sent, writes, filters } = pinFixture(channel)
  const response = await post(channel === 'telegram' ? { busStopId: stop.id } : {})
  expect(await response.json()).toEqual({ ok: true, notified: true })
  expect(row.collected_fields_json).toMatchObject({ ...initial, location_source: 'pin_drop', location_lat: 21.861, location_lng: 96.091 })
  if (channel === 'telegram') expect(row.collected_fields_json).toMatchObject({ bus_stop_id: stop.id, bus_stop_name: stop.name_my, awaiting_field: 'လိပ်စာ' })
  expect(row.collected_fields_json.pin_session_id).toBeUndefined()
  expect(Object.fromEntries(filters.at(-1)!)).toMatchObject({ conversation_state: 'eq.collecting', booking_id: 'is.null', is_bot_paused: 'eq.false', id: 'eq.request' })
  expect((await post({})).status).toBe(409)
  expect(writes).toHaveLength(1)
  expect(sent).toHaveLength(1)
  if (channel === 'telegram') expect(sent[0].reply_markup).toEqual({ remove_keyboard: true })
  expect(JSON.stringify(sent)).toContain('လိပ်စာ')
})

test('booking insert stores all five snapshot fields and updates customer defaults', async () => {
  const writes: Record<string, Fields> = {}
  mock.method(global, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const table = new URL(input instanceof Request ? input.url : String(input)).pathname.split('/').at(-1)!
    if (table === 'next_booking_number') return Response.json('MA-20270115-001')
    const values = JSON.parse(String(init?.body))
    if (init?.method === 'POST' || table === 'customers') writes[table] = values
    return Response.json({ id: 'b', ...values })
  })
  const snapshot = { bus_stop_id: stop.id, bus_stop_name: stop.name_my, location_lat: 21.861, location_lng: 96.091, location_source: 'pin_drop' }
  await createBooking('customer', 'mandalay', { ...bookingLocation(snapshot), serviceId: 's', serviceName: 'Cleaning',
    durationHours: 3, tier: 'standard', date: initial.date, shift: 'morning', township: stop.township, teamSize: 1,
    basePrice: 50000, urgentFee: 0, holidayFee: 0, addonsTotal: 0, discount: 0, totalPrice: 50000, packageId: 'none', sessionLabel: 'none' })
  expect(writes.bookings).toMatchObject({ ...snapshot, payment_method: 'prepaid', branch: 'mandalay' })
  expect(writes.customers).toMatchObject({ default_bus_stop_id: stop.id, default_lat: 21.861, default_lng: 96.091 })
})

test('worker directions format both links and omit unreleased coordinates', () => {
  expect(bookingDirections(null, null)).toBeNull()
  expect(bookingDirections(16.8, 96.15)).toEqual({ url: 'https://www.openstreetmap.org/directions?to=16.8,96.15', geo: 'geo:16.8,96.15?q=16.8,96.15' })
})
