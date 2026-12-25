import { expect, test } from '@playwright/test'
import { mock } from 'node:test'
import sharp from 'sharp'
import { PAYMENT_CHOICES, PAYMENT_DETAILS } from '@/lib/payment-info'
import { choosePayment, receiveSlip } from '@/lib/telegram-payment'

const token = process.env.TELEGRAM_BOT_TOKEN
test.beforeEach(() => { process.env.TELEGRAM_BOT_TOKEN = 'synthetic-only' })
test.afterEach(() => {
  mock.restoreAll()
  if (token === undefined) delete process.env.TELEGRAM_BOT_TOKEN
  else process.env.TELEGRAM_BOT_TOKEN = token
})

function simulate(mode: 'normal' | 'multiple' | 'lost race' | 'upload error' = 'normal') {
  const row = {
    id: 'booking-1', customer_id: 'c1', booking_number: 'MA-TEST-001', total_price: 50000,
    telegram_payment_method: 'CB', payment_slip_path: null,
  }
  const writes: Record<string, string>[] = []
  const calls: string[] = []
  mock.method(globalThis, 'fetch', async (input: Request | string | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const params = url.searchParams
    if (url.pathname.endsWith('/bookings')) {
      if (params.get('payment_status') !== 'eq.pending_verification' || params.get('payment_confirmed_at') !== 'is.null') {
        throw new Error('Missing pending filter')
      }
      if (init?.method === 'PATCH') {
        if (params.get('payment_slip_path') !== 'is.null' || params.get('id') !== 'eq.booking-1') throw new Error('Unsafe write')
        const patch = JSON.parse(String(init.body))
        writes.push(patch)
        if (mode === 'lost race') return Response.json(null)
        Object.assign(row, patch)
        return Response.json({ id: row.id })
      }
      if (params.get('requests.reply_channel_user_id') !== 'eq.456789' || params.get('requests.source_channel') !== 'eq.telegram') {
        return Response.json([])
      }
      return Response.json(mode === 'multiple' ? [row, { ...row, id: 'booking-2', booking_number: 'MA-TEST-002' }] : [row])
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
  return { calls, writes }
}

const photo = { photo: [{ file_id: 'small', width: 2, height: 2 }, { file_id: 'large', width: 8, height: 10 }] }
const documentSlip = { document: { file_id: 'document', mime_type: 'image/png' } }

test('only the selected method and actual total appear; Cash never requests a slip', async () => {
  const { writes, calls } = simulate()
  for (const method of PAYMENT_CHOICES) {
    const { text } = await choosePayment('456789', `TG_PAY|${method}|booking-1`)
    expect(text.includes('50,000')).toBe(true)
    expect(text.includes('Screenshot')).toBe(method !== 'Cash')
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
  test(`stores ${name} as a private booking image once, without confirming payment`, async () => {
    const { calls, writes } = simulate()
    expect((await receiveSlip('456789', media))?.text).toContain('လက်ခံရရှိပါပြီ')
    await receiveSlip('456789', media)
    expect(calls).toEqual([name, 'upload', 'task'])
    expect(writes).toEqual([{ payment_slip_path: expect.stringMatching(/^booking-1\/[\w-]+\.jpg$/) }])
  })
}

test('foreign, oversized and ambiguous uploads never guess a booking', async () => {
  const { calls } = simulate('multiple')
  expect(await receiveSlip('333', photo)).toBeNull()
  expect((await receiveSlip('456789', photo))?.text).toContain('Reply')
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
