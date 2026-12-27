import { expect } from '@playwright/test'
import { test } from '@/tests/helpers/server-action-context'
import { mock } from 'node:test'
import cache from 'next/cache'
import { confirmPaymentAction } from '@/app/admin/actions'

const bookingId = 'booking-1'
const bookingNumber = 'MA-20270115-001'
const payload = { payment_channel: 'KBZ', payment_ref: 'synthetic-ref' }

test.describe('Dashboard payment confirmation', () => {
  const originalToken = process.env.TELEGRAM_BOT_TOKEN

  test.beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = 'synthetic-payment-test'
    mock.method(cache, 'revalidatePath', () => {})
  })

  test.afterEach(() => {
    mock.restoreAll()
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN
    else process.env.TELEGRAM_BOT_TOKEN = originalToken
  })

  function simulate(mode: 'telegram' | 'messenger' | 'send failure' | 'lookup failure' | 'write failure') {
    const messages: Array<{ chat_id: string; text: string }> = []
    const payments: Array<Record<string, unknown>> = []
    const requests: string[] = []
    const errors = mock.method(console, 'error', () => {})
    mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const params = url.searchParams
      if (url.pathname.endsWith('/bookings') && init?.method === 'PATCH' && params.get('id') === 'eq.' + bookingId) {
        requests.push('update')
        if (mode === 'write failure') return Response.json({ message: 'write failed' }, { status: 400 })
        if (payments.length && params.get('payment_confirmed_at') === 'is.null') {
          return Response.json({ details: 'The result contains 0 rows' }, { status: 406 })
        }
        payments.push(JSON.parse(String(init.body)))
        return Response.json({ booking_number: bookingNumber })
      }
      if (url.pathname.endsWith('/request_events')) return Response.json({ id: 'event-1' })
      if (url.pathname.endsWith('/service_requests')) {
        requests.push('lookup')
        if (mode === 'lookup failure') return Response.json({ message: 'lookup failed' }, { status: 400 })
        const source = mode === 'messenger' ? 'messenger' : 'telegram'
        const matches = params.get('booking_id') === 'eq.' + bookingId &&
          (!params.has('source_channel') || params.get('source_channel') === 'eq.' + source)
        return Response.json(matches ? [{ reply_channel_user_id: '456789' }] : [])
      }
      if (url.hostname === 'api.telegram.org' && url.pathname.endsWith('/sendMessage')) {
        requests.push('send')
        messages.push(JSON.parse(String(init?.body)))
        if (mode === 'send failure') return Response.json({ ok: false }, { status: 403 })
        return Response.json({ ok: true })
      }
      throw new Error('Unexpected synthetic request')
    })
    return { messages, payments, requests, errors }
  }

  test('notifies the original Telegram chat once after payment is stored', async () => {
    const { messages, payments, requests } = simulate('telegram')
    await confirmPaymentAction(bookingId, payload)
    await confirmPaymentAction(bookingId, payload)
    expect(requests).toEqual(['update', 'lookup', 'send', 'update'])
    expect(payments).toEqual([expect.objectContaining({ ...payload, payment_status: 'confirmed' })])
    expect(messages).toEqual([{ chat_id: '456789', text: expect.stringContaining('ငွေလက်ခံရရှိပါပြီရှင်') }])
    expect(messages[0].text).toContain(bookingNumber)
    expect(messages[0].text).not.toContain(payload.payment_ref)
  })

  test('does not notify Telegram for a Messenger booking', async () => {
    const { messages, payments } = simulate('messenger')
    await confirmPaymentAction(bookingId, payload)
    expect(payments[0].payment_status).toBe('confirmed')
    expect(messages).toHaveLength(0)
  })

  for (const failure of ['send failure', 'lookup failure'] as const) {
    test(`${failure} is logged and payment stays confirmed`, async () => {
      const { payments, errors, messages } = simulate(failure)
      await confirmPaymentAction(bookingId, payload)
      expect(payments[0].payment_status).toBe('confirmed')
      expect(messages).toHaveLength(failure === 'send failure' ? 1 : 0)
      expect(errors.mock.calls.some(call => String(call.arguments[0]).includes('Payment notification failed'))).toBe(true)
    })
  }

  test('a failed payment update never triggers a receipt', async () => {
    const { requests } = simulate('write failure')
    await expect(confirmPaymentAction(bookingId, payload)).rejects.toThrow('write failed')
    expect(requests).toEqual(['update'])
  })
})
