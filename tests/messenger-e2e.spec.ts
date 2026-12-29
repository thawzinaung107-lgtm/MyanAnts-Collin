import { test, expect } from '@playwright/test'
import { createHmac } from 'node:crypto'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'

// Run with: npx playwright test tests/messenger-e2e.spec.ts --workers=1
// All network requests are blocked except intercepted Graph calls. No env files are loaded.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic'
process.env.MESSENGER_APP_SECRET = 'synthetic-test-secret'
process.env.MESSENGER_PAGE_ACCESS_TOKEN = 'synthetic'
process.env.MESSENGER_PAGE_ID = 'synthetic-page'
process.env.XPIKI_API_KEY = 'synthetic'
process.env.XPIKI_BASE_URL = 'https://model.example.invalid'
delete process.env.OPENAI_API_KEY

const RealDate = Date
const instant = '2026-04-30T18:00:00.000Z'
class FixedDate extends RealDate {
  constructor(...args: ConstructorParameters<typeof Date> | []) {
    if (args.length === 0) super(instant)
    else super(...(args as [string]))
  }
  static now() { return new RealDate(instant).getTime() }
}

type Row = Record<string, any>
let tables: Record<string, Row[]>
let messages: Row[]
let intent: Row
let chatCalls: number
let modelReply: Row | null
let failAddressInsert: boolean
let sequence = 0
const services = [
  { id: 'std3', name: '3hr Standard', tier: 'standard', duration_hours: 3, base_price: 50000, weekend_price: null, is_active: true },
  { id: 'vip3', name: '3hr VIP', tier: 'vip', duration_hours: 3, base_price: 75000, weekend_price: null, is_active: true },
  { id: 'std8', name: '8hr Standard', tier: 'standard', duration_hours: 8, base_price: 110000, weekend_price: 135000, is_active: true },
  { id: 'vip8', name: '8hr VIP', tier: 'vip', duration_hours: 8, base_price: 160000, weekend_price: null, is_active: true },
]

class Query {
  private predicates: Array<(r: Row) => boolean> = []
  private operation: 'select' | 'insert' | 'update' = 'select'
  private values: any
  private max = Infinity
  private singleRow = false
  private head = false
  constructor(private table: string) {}
  select(_columns?: string, options?: Row) { this.head = !!options?.head; return this }
  insert(values: Row | Row[]) { this.operation = 'insert'; this.values = values; return this }
  update(values: Row) { this.operation = 'update'; this.values = values; return this }
  eq(key: string, value: any) { this.predicates.push(r => r[key] === value); return this }
  is(key: string, value: null) { this.predicates.push(r => (r[key] ?? null) === value); return this }
  in(key: string, values: any[]) { this.predicates.push(r => values.includes(r[key])); return this }
  not(key: string, op: string, value: string) {
    if (op !== 'in') throw new Error(`Unsupported not operation: ${op}`)
    const values = value.slice(1, -1).split(',')
    this.predicates.push(r => !values.includes(r[key]))
    return this
  }
  contains(key: string, values: any[]) { this.predicates.push(r => values.every(v => r[key]?.includes(v))); return this }
  gt(key: string, value: any) { this.predicates.push(r => r[key] > value); return this }
  gte(key: string, value: any) { this.predicates.push(r => r[key] >= value); return this }
  like(key: string, value: string) { this.predicates.push(r => String(r[key]).startsWith(value.replace(/%$/, ''))); return this }
  ilike(key: string, value: string) { this.predicates.push(r => String(r[key]).toLowerCase().includes(value.replace(/%/g, '').toLowerCase())); return this }
  or(value: string) {
    const clauses = value.split(',').map(s => s.split('.eq.'))
    this.predicates.push(r => clauses.some(([key, v]) => r[key] === v)); return this
  }
  order(_key: string, _options?: Row) { return this }
  limit(n: number) { this.max = n; return this }
  maybeSingle() { this.singleRow = true; return this }
  single() { this.singleRow = true; return this }
  then(resolve: (value: any) => any, reject?: (reason: any) => any) {
    try {
      const rows = tables[this.table] ?? (tables[this.table] = [])
      let found: Row[]
      if (this.operation === 'insert') {
        if (this.table === 'customer_addresses' && failAddressInsert) return Promise.resolve(resolve({ data: null, count: 0, error: { message: 'synthetic address failure' } }))
        found = (Array.isArray(this.values) ? this.values : [this.values]).map((v: Row) => ({ id: `row-${++sequence}`, created_at: new Date().toISOString(), ...structuredClone(v) }))
        rows.push(...found)
      } else {
        found = rows.filter(r => this.predicates.every(p => p(r))).slice(0, this.max)
        if (this.operation === 'update') found.forEach(r => Object.assign(r, structuredClone(this.values)))
      }
      const count = found.length
      // Return snapshots like the Supabase client, rather than references to stored rows.
      const data = this.head ? null : structuredClone(this.singleRow ? found[0] ?? null : found)
      return Promise.resolve(resolve({ data, count, error: null }))
    } catch (e) { return reject ? Promise.resolve(reject(e)) : Promise.reject(e) }
  }
}

// Require after environment setup. The real POST, Messenger send functions, pricing,
// booking engine, date helpers and system prompt are exercised.
const originalFetch = global.fetch
// The Anthropic SDK captures fetch during client construction.
global.fetch = ((input: RequestInfo | URL, init?: RequestInit) => global.fetch(input, init)) as typeof fetch
const supabase = require('../lib/supabase')
const claude = require('../lib/claude')
const { TEMPLATES } = require('../lib/messenger')
const { POST } = require('../app/api/messenger/webhook/route')
global.fetch = originalFetch

let mocks: Array<{ mock: { restore(): void } }>
test.beforeEach(() => {
  global.Date = FixedDate as DateConstructor
  tables = {
    services: structuredClone(services),
    pricing_settings: [{key:'stack_weekend_fee_on_weekend_price', value_bool:false}],
    addons: [ { id: 'tools', name: 'Tools Kit', price: 15000, is_active: true }, { id: 'chem', name: 'Chemicals Kit', price: 25000, is_active: true }, { id: 'pro', name: 'Full Pro-Kit', price: 35000, is_active: true } ],
    workers: [ { id: 'worker-std', tier: 'standard', employment_status: 'active' }, { id: 'worker-vip', tier: 'vip', employment_status: 'active' } ],
    worker_schedules: ['worker-std', 'worker-vip'].flatMap(worker_id => ['2026-05-04', '2026-05-11'].map(week_start => ({ worker_id, week_start, available_days: ['mon','tue','wed','thu','fri','sat','sun'], available_shifts: ['morning','noon'] }))),
  }
  messages = []; intent = { intent: 'other' }; chatCalls = 0; sequence = 0; modelReply = null; failAddressInsert = false
  mocks = [
    mock.method(supabase.supabaseAdmin, 'from', (table: string) => new Query(table)),
    mock.method(supabase.supabaseRead, 'from', (table: string) => new Query(table)),
    mock.method(claude, 'extractBookingIntentFromHistory', async () => intent),
    mock.method(supabase.supabaseAdmin, 'rpc', async (name: string, args: { p_date: string }) => {
      if (name !== 'next_booking_number') throw new Error(`Unexpected RPC: ${name}`)
      const ds = args.p_date.replace(/-/g, '')
      const counters = tables.booking_number_counters ?? (tables.booking_number_counters = [])
      let counter = counters.find(row => row.date_key === ds)
      if (!counter) { counter = { date_key: ds, last_seq: 0 }; counters.push(counter) }
      counter.last_seq++
      return { data: `MA-${ds}-${String(counter.last_seq).padStart(3, '0')}`, error: null }
    }),
    mock.method(claude, 'chat', async () => { chatCalls++; return 'AI fallback reply ရှင်' }),
    mock.method(global, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (url.hostname === 'model.example.invalid' && modelReply) {
        return new Response(JSON.stringify({ id: 'synthetic', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify(modelReply) }], model: 'synthetic', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.hostname !== 'graph.facebook.com') throw new Error(`Network blocked: ${url.hostname}`)
      const body = JSON.parse(String(init?.body))
      if (body.message) messages.push(body)
      return new Response(JSON.stringify({ recipient_id: 'synthetic', message_id: 'synthetic' }), { status: 200 })
    }),
  ]
})
test.afterEach(() => {
  for (const m of mocks) m.mock.restore()
  global.Date = RealDate
})

async function send(psid: string, content: { text?: string; payload?: string; media?: boolean }) {
  const previousCount = messages.length
  const message: Row = { mid: `mid-${++sequence}` }
  if (content.payload) { message.text = content.payload; message.quick_reply = { payload: content.payload } }
  else if (content.media) message.attachments = [{ type: 'image', payload: { url: 'https://example.invalid/slip' } }]
  else message.text = content.text
  const body = JSON.stringify({ object: 'page', entry: [{ id: 'synthetic-page', time: Date.now(), messaging: [{ sender: { id: psid }, recipient: { id: 'synthetic-page' }, timestamp: Date.now(), message }] }] })
  const signature = 'sha256=' + createHmac('sha256', 'synthetic-test-secret').update(body).digest('hex')
  const response = await POST(new NextRequest('http://localhost/api/messenger/webhook', { method: 'POST', headers: { 'x-hub-signature-256': signature }, body }))
  expect(response.status).toBe(200)
  expect(messages.length, `No new reply for ${JSON.stringify(content)}; logs: ${JSON.stringify(tables.webhook_error_log)}`).toBe(previousCount + 1)
  const reply = messages.at(-1)?.message
  expect(reply, `No reply for ${JSON.stringify(content)}; logs: ${JSON.stringify(tables.webhook_error_log)}`).toBeTruthy()
  return reply as Row
}
function payloads(reply: Row) { return (reply.quick_replies ?? []).map((r: Row) => r.payload) }
function setIntent(next: Row) { intent = next }
function validateReplies() {
  expect(messages.length).toBeGreaterThan(0)
  for (const body of messages) {
    expect(body.messaging_type).toBe('RESPONSE')
    const reply = body.message
    expect(reply.quick_replies?.length ?? 0).toBeLessThanOrEqual(13)
    for (const button of reply.quick_replies ?? []) expect(button.title.length, button.title).toBeLessThanOrEqual(20)
    const text = reply.text ?? reply.attachment?.payload?.text
    expect(text).not.toMatch(/ခင်ဗျ/)
    expect(text).not.toMatch(/(?<![\d,])(?:45,000|65,000|100,000|120,000|140,000|12,000|21,000)(?![\d,])/)
    expect(text).not.toMatch(/(?:urgent|holiday|survey|pro.?kit)[^\n]*\b(?:10,000|30,000)\s*ks/i)
    for (const button of reply.quick_replies ?? []) {
      expect(button.title).not.toMatch(/(?<![\d,])(?:45,000|65,000|100,000|120,000|140,000|12,000|21,000)(?![\d,])/)
      expect(button.title).not.toMatch(/ခင်ဗျ|pro.?kit[^\n]*\b30,000/i)
    }
  }
}

test.afterEach(() => validateReplies())

function expectRecovery(reply: Row) {
  expect(payloads(reply)).toEqual(['BOOKING:RESUME', 'BOOKING:RESTART'])
  expect(reply.quick_replies.map((b: Row) => b.title)).toEqual(['▶️ ဆက်လုပ်မယ်', '🔄 အစကနေ ပြန်စမယ်'])
  expect(reply.quick_replies.map((b: Row) => b.title.length)).toEqual([13, 17])
}

test('fresh greeting, side inquiry and off-topic text preserve the exact draft; Resume and Restart', async () => {
  const psid = 'recovery'
  await send(psid, { text: 'Hi' })
  const request = tables.service_requests[0]
  const draft = { service_type: '3hr standard', date: '2026-05-05', customer_name: 'Su', phone: '09123456789', date_confirmed: false }
  request.collected_fields_json = structuredClone(draft)
  request.updated_at = new Date(Date.now() - 86400000).toISOString()
  for (const text of ['Hi', 'မင်္ဂလာပါ', 'ဟိုင်း', 'Hello!', 'ဟယ်လို']) {
    const reply = await send(psid, { text })
    expectRecovery(reply)
    expect(reply.text).toContain('2026-05-05')
  }
  expect(chatCalls).toBe(0)
  setIntent({ intent: 'inquiry', service_type: '8hr vip', date: '2026-05-10', phone: '09999999999' })
  const prices = await send(psid, { text: 'ဈေးနှုန်းဘယ်လောက်လဲ' })
  expect(prices.text).toContain('50,000')
  expectRecovery(prices)
  const question = await send(psid, { text: 'Do you bring cleaning supplies?' })
  expect(question.text).toMatch(/^AI fallback reply/)
  expectRecovery(question)
  setIntent({ intent: 'other', customer_name: 'Guess' })
  expectRecovery(await send(psid, { text: 'Tell me a joke' }))
  expect(request.collected_fields_json).toEqual(draft)
  expect(payloads(await send(psid, { payload: 'BOOKING:RESUME' }))).toEqual(['DATE_OK', 'DATE_REDO'])
  await send(psid, { text: 'Hey' })
  expect(payloads(await send(psid, { payload: 'BOOKING:RESTART' }))).toContain('SELECT_SERVICE|3hr vip')
  expect(request.collected_fields_json).toEqual({})
  expect(request.original_extracted_json).toBeNull()
  await send(psid, { payload: 'SELECT_SERVICE|3hr vip' })
  expect(request.collected_fields_json).toEqual({ service_type: '3hr vip', team_size: 1 })
})

test('stale draft expires before customer attachment or stale button dispatch', async () => {
  for (const input of [{ text: 'Hi' }, { payload: 'BOOKING:RESUME' }, { payload: 'CONFIRM_PAY' }]) {
    const psid = `stale-${sequence}`
    await send(psid, { text: 'Hello' })
    const request = tables.service_requests.at(-1)!
    seedReturning(psid)
    request.updated_at = new Date(Date.now() - 86400001).toISOString()
    request.collected_fields_json = { service_type: '3hr vip', date: '2026-05-05', pin_session_id: 'expired', township: 'Bahan' }
    const reply = await send(psid, input)
    expect(payloads(reply)).toContain('INTENT_CLEANING')
    expect(payloads(reply)).not.toContain('BOOKING:RESUME')
    expect(request.collected_fields_json).toEqual({})
    expect(tables.bookings).toHaveLength(1) // only the existing booking
  }
})

for (const edit of ['ကားမှတ်တိုင်ပြင်ချင်တာပါ', 'BOOKING:EDIT_LOCATION', 'change location']) {
  test(`Messenger confirmation: ${edit}, Resume picker, select new stop and Resume card`, async () => {
    const psid = 'edit'
    const card = await startBooking(psid, 3, '2026-05-05')
    expect(card.text).toContain('🚏 ကားမှတ်တိုင်: Pagoda')
    const request = tables.service_requests[0]
    const stop = { id: 'new-stop', name_my: 'ဈေးကွေ့', township: 'Bahan', branch: 'yangon', source: 'osm',
      is_active: true, is_featured: true, lat: 16.82, lng: 96.16 }
    tables.bus_stops = [stop]
    Object.assign(request.collected_fields_json, { bus_stop_id: 'old', location_source: 'bus_stop', location_lat: 16.8, location_lng: 96.1 })
    expect(payloads(await send(psid, { payload: 'EDIT_BOOKING' }))).toContain('BOOKING:EDIT_LOCATION')
    const picker = await send(psid, edit.startsWith('BOOKING:') ? { payload: edit } : { text: edit })
    expect(payloads(picker)).toEqual(['BUSSTOP:new-stop', 'BUSSTOP:PIN', 'BUSSTOP:MANUAL'])
    const fields = structuredClone(request.collected_fields_json)
    for (const key of ['bus_stop', 'bus_stop_name', 'bus_stop_id', 'location_source', 'location_lat', 'location_lng']) expect(fields[key]).toBeUndefined()
    expect(fields.pin_session_id).toBeTruthy()
    expect(fields.address).toBe('12 Main Street')
    expectRecovery(await send(psid, { text: 'မင်္ဂလာပါ' }))
    expect(request.collected_fields_json).toEqual(fields)
    expect(payloads(await send(psid, { payload: 'BOOKING:RESUME' }))).toEqual(payloads(picker))
    const pin = await send(psid, { payload: 'BUSSTOP:PIN' })
    expect(pin.attachment.payload.buttons[0].url).toContain(`/map/pin?session=${request.collected_fields_json.pin_session_id}`)
    expect(payloads(await send(psid, { payload: 'BUSSTOP:new-stop' }))).toContain('ADDR_OK')
    await send(psid, { payload: 'ADDR_OK' })
    expectRecovery(await send(psid, { text: 'Hi' }))
    const resumed = await send(psid, { payload: 'BOOKING:RESUME' })
    expect(resumed.text).toContain(`🚏 ကားမှတ်တိုင်: ${stop.name_my}`)
    expect(resumed.text).not.toContain('Pagoda')
    expect(payloads(resumed)).toContain('CONFIRM_PAY')
  })
}

for (const manual of [false, true]) test(`location menu, map URL and ${manual ? 'manual landmark' : 'featured stop'} reach booking`, async () => {
  const psid = 'location-user'
  await send(psid, { text: 'Hello' })
  const request = tables.service_requests[0]
  request.collected_fields_json = { customer_name: 'Su Su', phone: '09123456789', service_type: '3hr standard',
    date: '2026-05-05', shift: 'morning', date_confirmed: true }
  const stop = { id: 'stop-1', township: 'Bahan', branch: 'yangon', is_active: true, is_featured: true, name_my: 'ဈေးကွေ့', lat: 16.82, lng: 96.16 }
  tables.bus_stops = manual ? [] : [stop]
  setIntent({ intent: 'booking', township: 'ဗဟန်း' })
  const menu = await send(psid, { text: 'ဗဟန်း' })
  expect(payloads(menu)).toContain('BUSSTOP:PIN')
  const pin = await send(psid, { payload: 'BUSSTOP:PIN' })
  expect(pin.attachment.payload.buttons[0].url).toContain(`/map/pin?session=${request.collected_fields_json.pin_session_id}`)
  expect(pin.text).toBeUndefined()
  if (manual) {
    await send(psid, { payload: 'BUSSTOP:MANUAL' })
    await send(psid, { text: 'Market' })
  } else {
    expect(payloads(menu)).toContain('BUSSTOP:stop-1')
    await send(psid, { payload: 'BUSSTOP:stop-1' })
  }
  expect(request.collected_fields_json.pin_session_id).toBeUndefined()
  expect(payloads(await send(psid, { text: '12 Main Street' }))).toContain('ADDR_OK')
  await send(psid, { payload: 'ADDR_OK' })
  await send(psid, { payload: 'CONFIRM_PAY' })
  expect(tables.bookings[0]).toMatchObject(manual
    ? { location_source: 'text_only', bus_stop_name: 'Market', location_lat: null, location_lng: null, bus_stop_id: null }
    : { location_source: 'bus_stop', bus_stop_name: stop.name_my, location_lat: stop.lat, location_lng: stop.lng, bus_stop_id: stop.id })
})

async function startBooking(psid: string, duration: 3 | 8, date: string) {
  await send(psid, { text: 'Hello' })
  expect(payloads(await send(psid, { payload: 'INTENT_CLEANING' }))).toContain(`SELECT_SERVICE|${duration}hr standard`)
  await send(psid, { payload: `SELECT_SERVICE|${duration}hr standard` })
  setIntent({ intent: 'booking', customer_name: 'Su Su', phone: '09123456789' })
  await send(psid, { text: 'Su Su 09-123-456-789' })
  setIntent({ intent: 'booking', date })
  expect(payloads(await send(psid, { text: date }))).toContain('DATE_OK')
  const afterDate = await send(psid, { payload: 'DATE_OK' })
  if (duration === 3) {
    const shift = payloads(afterDate).find((p: string) => p.startsWith('SELECT_SHIFT|') && p.endsWith('|morning'))
    expect(shift).toBeTruthy()
    await send(psid, { payload: shift })
  } else {
    expect(payloads(afterDate).some((p: string) => p.startsWith('SELECT_SHIFT|'))).toBe(false)
  }
  setIntent({ intent: 'booking', township: 'Bahan', bus_stop: 'Pagoda', address: '12 Main Street' })
  const address = await send(psid, { text: '12 Main Street, Bahan, Pagoda' })
  expect(payloads(address)).toEqual(expect.arrayContaining(['ADDR_OK', 'ADDR_REDO']))
  return send(psid, { payload: 'ADDR_OK' })
}

test('1: new customer 3hr booking and address persistence', async () => {
  const card = await startBooking('new-3', 3, '2026-05-05')
  expect(card.text).toContain('Service: 50,000 ks')
  expect(card.text).toContain('စုစုပေါင်း: 50,000 ks')
  expect(payloads(card)).toContain('CONFIRM_PAY')
  await send('new-3', { payload: 'CONFIRM_PAY' })
  expect(tables.bookings).toHaveLength(1)
  expect(tables.bookings[0]).toMatchObject({ shift: 'morning', base_price: 50000, total_price: 50000 })
  expect(tables.customers[0].phone).toBe('09123456789')
  expect(tables.customer_addresses[0]).toMatchObject({ address: '12 Main Street', township: 'Bahan', bus_stop: 'Pagoda' })
})

test('1b: real extraction normalizes a formatted Myanmar phone', async () => {
  // Keep the real extractor and parser; mock only its model HTTP response.
  mocks[2].mock.restore()
  modelReply = { intent: 'booking', customer_name: 'Su Su', phone: '09-123-456-789' }
  await send('phone-parser', { text: 'Hello' })
  await send('phone-parser', { text: 'Su Su 09-123-456-789' })
  expect(tables.customers[0].phone).toBe('09123456789')
})

test('1c: address persistence failure does not prevent booking', async () => {
  const card = await startBooking('address-failure', 3, '2026-05-05')
  expect(payloads(card)).toContain('CONFIRM_PAY')
  failAddressInsert = true
  await send('address-failure', { payload: 'CONFIRM_PAY' })
  expect(tables.bookings).toHaveLength(1)
  expect(tables.webhook_error_log.some(r => r.error_message === 'Failed to save confirmed customer address')).toBe(true)
})

test('2: new customer 8hr full-day weekday and weekend', async () => {
  for (const [psid, date, service, total] of [['new-8-weekday', '2026-05-05', '110,000', 110000], ['new-8-weekend', '2026-05-09', '135,000', 135000]] as const) {
    const card = await startBooking(psid, 8, date)
    expect(card.text).toContain('9:00 AM - 5:00 PM')
    expect(card.text).toContain(`Service: ${service} ks`)
    expect(card.text).toContain(`စုစုပေါင်း: ${total.toLocaleString('en-US')} ks`)
    await send(psid, { payload: 'CONFIRM_PAY' })
    expect(tables.bookings.at(-1)).toMatchObject({ shift: 'full_day', total_price: total })
  }
})

test('dynamic pricing settings and addon prices reach booking and prompt', async () => {
  tables.pricing_settings = [
    {key:'stack_weekend_fee_on_weekend_price', value_bool:true},
    {key:'weekend_fee', value_int:23000}, {key:'survey_fee', value_int:41000},
    {key:'urgent_fee', value_int:19000}, {key:'overtime_vip_rate', value_int:27000},
  ]
  tables.addons[0].price = 17000
  const card = await startBooking('dynamic', 8, '2026-05-09')
  expect(card.text).toContain('158,000 ks')
  expect(card.quick_replies.find((r: Row) => r.payload === 'ADDON_TOOLS').title).toContain('17,000')
  await send('dynamic', { payload: 'CONFIRM_PAY' })
  expect(tables.bookings.at(-1)?.total_price).toBe(158000)
  await send('survey-dynamic', { text: 'Hello' })
  const survey = await send('survey-dynamic', { payload: 'INTENT_OTHER_SERVICE' })
  expect(survey.text).toContain('41,000')
  const engine = require('../lib/booking-engine')
  const settings = await engine.getPricingSettings()
  const pricing = await engine.fetchPricingData()
  const prompt = claude.buildMessengerSystemPrompt({ ...pricing, settings })
  expect(prompt).toContain('19,000')
  expect(prompt).toContain('27,000')
  expect(prompt).toContain('17,000')
})

function seedReturning(psid: string) {
  tables.customers = [{ id: 'customer-existing', messenger_psid: psid, name: 'Returning Su', phone: '09123456789' }]
  tables.bookings = [{ id: 'existing-booking', booking_number: 'MA-EXISTING', customer_id: 'customer-existing', status: 'pending_assignment', service_date: '2026-05-05', shift: 'morning' }]
  tables.customer_packages = [{ id: 'pkg', customer_id: 'customer-existing', service_id: 'std3', status: 'active', remaining_sessions: 3, total_sessions: 10, expiry_date: '2027-01-01' }]
}

test('3: returning PSID greeting, package and booking status', async () => {
  seedReturning('returning')
  const greeting = await send('returning', { text: 'Hello' })
  expect(greeting.text).toContain('Returning Su')
  expect(greeting.text).toContain('3/10')
  setIntent({ intent: 'status_check' })
  const reply = await send('returning', { text: 'status' })
  expect(reply.text).toContain('MA-EXISTING')
  expect(reply.text).not.toContain('ဖုန်းနံပါတ်')
})

test('4: customer service inquiry, job, complaint, cancellation and other', async () => {
  for (const kind of ['inquiry', 'job_apply', 'complaint', 'cancellation', 'other']) {
    const psid = `service-${kind}`
    if (kind === 'cancellation') seedReturning(psid)
    await send(psid, { text: 'Hello' })
    setIntent({ intent: kind })
    const callsBefore = chatCalls
    const reply = await send(psid, { text: kind })
    if (kind === 'inquiry') {
      for (const price of ['50,000', '75,000', '110,000', '135,000', '160,000', '15,000']) expect(reply.text).toContain(price)
      expect(payloads(reply).length).toBeGreaterThan(0)
    } else if (kind === 'job_apply') {
      expect(reply.text).toContain('ကျွန်မ'); expect(reply.text).toContain('09 765 483 929'); expect(reply.text).toContain('ygnhr.myanants@gmail.com')
    } else if (kind === 'complaint') {
      expect(reply.text).toBe(TEMPLATES.complaintAck)
      expect(tables.ops_tasks.some(r => r.type === 'messenger_complaint')).toBe(true)
      expect(tables.service_requests.find(r => r.reply_channel_user_id === psid)).toMatchObject({ conversation_state: 'handed_off', is_bot_paused: true })
    } else if (kind === 'cancellation') {
      expect(tables.ops_tasks.some(r => r.type === 'messenger_cancellation' && r.booking_id === 'existing-booking')).toBe(true)
      expect(tables.bookings[0].status).toBe('pending_assignment')
    } else {
      expect(reply.text).toBe('AI fallback reply ရှင်'); expect(chatCalls).toBe(callsBefore + 1)
      expect(tables.service_requests.find(r => r.reply_channel_user_id === psid)).toMatchObject({ conversation_state: 'collecting', is_bot_paused: false })
      expect(tables.ops_tasks.filter(r => r.content?.includes(psid))).toHaveLength(0)
    }
  }
})

test('5: media attachment bypass logs and creates ops task', async () => {
  const reply = await send('media', { media: true })
  expect(reply.text).toContain('ဓာတ်ပုံ')
  expect(tables.message_log.some(r => r.direction === 'inbound' && r.message_type === 'attachment')).toBe(true)
  expect(tables.ops_tasks.some(r => r.type === 'messenger_media')).toBe(true)
  expect(chatCalls).toBe(0)
})

test('7: Yangon dates and weekday at 18:00 UTC', async () => {
  expect(claude.buildMessengerSystemPrompt()).toContain('2026-05-01 (သောကြာ)')
  for (const [payload, expected, weekday] of [['TODAY','2026-05-01', 'Friday'], ['TOMORROW','2026-05-02', 'Saturday'], ['THIS_SAT','2026-05-02', 'Saturday']]) {
    const psid = `date-${payload}`
    await send(psid, { text: 'Hello' })
    tables.customers = [...(tables.customers ?? []), { id: psid, messenger_psid: psid, name: 'Su Su', phone: '09123456789' }]
    const request = tables.service_requests.find(r => r.reply_channel_user_id === psid)!
    request.customer_id = psid
    request.collected_fields_json = { service_type: '3hr standard', team_size: 1 }
    const reply = await send(psid, { payload })
    expect(reply.text).toContain(weekday)
    expect(tables.service_requests.find(r => r.reply_channel_user_id === psid)?.collected_fields_json.date).toBe(expected)
  }
})
