import { expect, test } from '@playwright/test'
import { mock } from 'node:test'
import sharp from 'sharp'
import { PAYMENT_CHOICES, PAYMENT_DETAILS } from '@/lib/payment-info'
import { choosePayment, receiveSlip } from '@/lib/telegram-payment'
import { serviceKeyboard } from '@/lib/telegram-fallback'

const token = process.env.TELEGRAM_BOT_TOKEN
test.beforeEach(() => { process.env.TELEGRAM_BOT_TOKEN = 'synthetic-only' })
test.afterEach(() => {
  mock.restoreAll()
  if (token === undefined) delete process.env.TELEGRAM_BOT_TOKEN
  else process.env.TELEGRAM_BOT_TOKEN = token
})

function simulate(mode: 'normal' | 'multiple' | 'mixed' | 'lost race' | 'upload error' = 'normal') {
  const row = {
    id: 'booking-1', customer_id: 'c1', booking_number: 'MA-TEST-001', total_price: 50000,
    telegram_payment_method: 'CB', payment_slip_path: null,
  }
  const writes: Record<string, string>[] = []
  const calls: string[] = []
  const rows = [row]
  if (mode === 'multiple') rows.push({ ...row, id: 'booking-2', booking_number: 'MA-TEST-002', total_price: 75000 })
  const choices = new Map<string, Record<string, string>>()
  mock.method(globalThis, 'fetch', async (input: Request | string | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const params = url.searchParams
    if (url.pathname.endsWith('/external_messages')) {
      if (init?.method === 'POST') {
        const entry = JSON.parse(String(init.body))
        choices.set('eq.' + entry.external_message_id, { ...entry, created_at: new Date().toISOString() })
        return Response.json({})
      }
      const key = params.get('external_message_id') ?? ''
      const entry = choices.get(key)
      if (!entry || params.get('sender_handle') !== 'eq.' + entry.sender_handle ||
          params.get('channel') !== 'eq.telegram' || params.get('message_type') !== 'eq.telegram_slip_choice') {
        return Response.json(null)
      }
      if (init?.method === 'DELETE') choices.delete(key)
      return Response.json(entry)
    }
    if (url.pathname.endsWith('/bookings')) {
      if (params.get('payment_status') !== 'eq.pending_verification' || params.get('payment_confirmed_at') !== 'is.null') {
        throw new Error('Missing pending filter')
      }
      if (init?.method === 'PATCH') {
        const target = rows.find(r => params.get('id') === 'eq.' + r.id)
        if (params.get('payment_slip_path') !== 'is.null' || !target || target.payment_slip_path) throw new Error('Unsafe write')
        const patch = JSON.parse(String(init.body))
        writes.push(patch)
        if (mode === 'lost race') target.total_price += 1000
        if (patch.payment_slip_path && params.get('total_price') !== 'eq.' + target.total_price) return Response.json(null)
        Object.assign(target, patch)
        return Response.json({ id: target.id })
      }
      if (params.get('requests.reply_channel_user_id') !== 'eq.456789' || params.get('requests.source_channel') !== 'eq.telegram') {
        return Response.json([])
      }
      if (mode === 'mixed') return Response.json([
        { ...row, id: 'cash', telegram_payment_method: 'Cash' },
        { ...row, id: 'undecided', telegram_payment_method: null },
        { ...row, id: 'received', payment_slip_path: 'received/slip.jpg' },
        row,
      ])
      return Response.json(rows.filter(r => !params.has('id') || params.get('id') === 'eq.' + r.id))
    }
    if (url.pathname.endsWith('/getFile')) {
      calls.push(JSON.parse(String(init?.body)).file_id)
      return Response.json({ ok: true, result: { file_path: 'photos/test.png' } })
    }
    if (url.pathname.endsWith('/test.png')) {
      const png = await sharp({ create: { width: 8, height: 10, channels: 3, background: 'white' } }).png().toBuffer()
      return new Response(new Uint8Array(png))
    }
    if (url.pathname.includes('/storage/v1/object/payment-slips')) {
      if (init?.method === 'DELETE') { calls.push('clean'); return Response.json([]) }
      calls.push('upload')
      if (mode === 'upload error') return Response.json({ message: 'failed' }, { status: 400 })
      return Response.json({ Key: url.pathname })
    }
    if (url.pathname.endsWith('/ops_tasks')) { calls.push('task'); return Response.json({}) }
    throw new Error('Unexpected request')
  })
  return { calls, writes, rows, choices }
}

const photo = { photo: [{ file_id: 'small', width: 2, height: 2 }, { file_id: 'large', width: 8, height: 10 }] }
const documentSlip = { document: { file_id: 'document', mime_type: 'image/png' } }

test('only the selected method and actual total appear; Cash never requests a slip', async () => {
  const { writes, calls } = simulate()
  for (const method of PAYMENT_CHOICES) {
    const { text } = await choosePayment('456789', `TG_PAY|${method}|booking-1`)
    expect(text.includes('50,000')).toBe(true)
    expect(text.includes('Screenshot')).toBe(method !== 'Cash')
    if (method !== 'Cash') expect(text.split('\n').at(-1)).toBe('ငွေလွှဲပြေစာ Screenshot လေး ဒီမှာ ပို့ပေးပါရှင်')
    for (const [key, line] of Object.entries(PAYMENT_DETAILS)) expect(text.includes(line)).toBe(method === key)
    if (method === 'Cash') expect(text).toContain('ဝန်ထမ်းလာမှ ပေးပါ')
  }
  await receiveSlip('456789', photo)
  await choosePayment('999', 'TG_PAY|CB|booking-1')
  await choosePayment('456789', 'TG_PAY|unknown|booking-1')
  expect(writes).toEqual(PAYMENT_CHOICES.map(telegram_payment_method => ({ telegram_payment_method })))
  expect(calls).toEqual([])
})

for (const [name, media] of [['large', photo], ['document', documentSlip]] as const) {
  test(`auto-links ${name} without Reply to the only eligible booking, once`, async () => {
    const { calls, writes } = simulate('mixed')
    expect((await receiveSlip('456789', media))?.text).toContain('လက်ခံရရှိပါပြီ')
    await receiveSlip('456789', media)
    expect(calls).toEqual([name, 'upload', 'task'])
    expect(writes).toEqual([{ payment_slip_path: expect.stringMatching(/^booking-1\/[\w-]+\.jpg$/) }])
  })
}

test('no pending payment explains the situation and offers service buttons', async () => {
  const { calls, writes } = simulate()
  expect(await receiveSlip('333', photo)).toEqual({
    text: 'ငွေပေးချေမှု စောင့်နေတဲ့ Booking မရှိသေးပါရှင်', markup: serviceKeyboard(),
  })
  expect(calls).toEqual([])
  expect(writes).toEqual([])
})

test('two pending payments: choose by number and amount, reuse the original upload only once', async () => {
  const { calls, writes } = simulate('multiple')
  const prompt = await receiveSlip('456789', { photo: [{ file_id: 'long'.repeat(40), width: 10, height: 8 }] })
  expect(prompt?.text).not.toContain('Reply')
  const buttons = prompt!.markup!.inline_keyboard.flat()
  expect(buttons.map(b => b.text)).toEqual(['#MA-TEST-001 · 50,000 ကျပ်', '#MA-TEST-002 · 75,000 ကျပ်'])
  for (const button of buttons) expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64)
  await choosePayment('333', buttons[1].callback_data)
  expect(calls).toEqual([])
  expect(writes).toEqual([])
  const result = await choosePayment('456789', buttons[1].callback_data)
  expect(result.relatedBookingId).toBe('booking-2')
  expect(result.text).toContain('လက်ခံရရှိပါပြီ')
  await choosePayment('456789', buttons[0].callback_data)
  expect(calls).toEqual(['long'.repeat(40), 'upload', 'task'])
  expect(writes).toEqual([{ payment_slip_path: expect.stringMatching(/^booking-2\//) }])
})

test('expired booking buttons cannot attach the old screenshot', async () => {
  const { calls, choices } = simulate('multiple')
  const prompt = await receiveSlip('456789', documentSlip)
  choices.forEach(entry => { entry.created_at = new Date(0).toISOString() })
  await choosePayment('456789', prompt!.markup!.inline_keyboard[0][0].callback_data)
  expect(calls).toEqual([])
})

test('a stale choice cannot attach to a changed booking or the remaining booking', async () => {
  const { calls, rows, writes } = simulate('multiple')
  const prompt = await receiveSlip('456789', documentSlip)
  rows[1].telegram_payment_method = 'Cash'
  await choosePayment('456789', prompt!.markup!.inline_keyboard[1][0].callback_data)
  await receiveSlip('456789', { ...photo, reply_to_message: { text: 'Booking #MA-OLD-001' } })
  expect(calls).toEqual([])
  expect(writes).toEqual([])
})

test('Reply still targets one booking and rejects oversized or foreign uploads', async () => {
  const { calls } = simulate('multiple')
  expect(await receiveSlip('456789', { ...photo, from: { id: 333 } })).toBeNull()
  const reply_to_message = { text: 'Booking #MA-TEST-001' }
  await receiveSlip('456789', { reply_to_message, document: { file_id: 'huge', file_size: 6_000_000 } })
  expect(calls).toEqual([])
  await receiveSlip('456789', { ...photo, reply_to_message })
  expect(calls).toContain('upload')
})

for (const mode of ['lost race', 'upload error'] as const) {
  test(`${mode} never reports that the slip was linked`, async () => {
    mock.method(console, 'error', () => {})
    const { calls } = simulate(mode)
    expect((await receiveSlip('456789', photo))?.text).toContain('မသိမ်းနိုင်')
    expect(calls.includes('clean')).toBe(mode === 'lost race')
    expect(calls).not.toContain('task')
  })
}
