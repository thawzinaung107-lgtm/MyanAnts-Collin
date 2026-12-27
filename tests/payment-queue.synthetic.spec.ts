import { expect } from '@playwright/test'
import { test } from '@/tests/helpers/server-action-context'
import { mock } from 'node:test'
import { getPaymentQueue } from '@/app/admin/payment-queue/queue'

test.afterEach(() => mock.restoreAll())

test('queue signs only matching booking images and distinguishes missing, inaccessible and Cash rows', async () => {
  const path = 'b1/00000000-0000-0000-0000-000000000001.jpg'
  const requests: unknown[] = []
  mock.method(globalThis, 'fetch', async (input: Request | URL | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.pathname.endsWith('/bookings')) return Response.json([
      { id: 'b1', telegram_payment_method: 'KBZ', payment_slip_path: path },
      { id: 'b2', telegram_payment_method: 'CB', payment_slip_path: path },
      { id: 'b3', telegram_payment_method: 'Cash', payment_slip_path: null },
    ])
    if (!url.pathname.endsWith('/object/sign/payment-slips')) throw new Error('Unexpected endpoint')
    requests.push(JSON.parse(String(init?.body)))
    return Response.json([{ path, signedURL: '/object/sign/payment-slips/preview.jpg', error: null }])
  })
  const { rows } = await getPaymentQueue()
  expect(requests).toEqual([{ paths: [path], expiresIn: 600 }])
  expect(rows[0]).toMatchObject({ telegram_payment_method: 'KBZ', slipUrl: expect.stringContaining('preview.jpg') })
  expect(rows[0]).not.toHaveProperty('payment_slip_path')
  expect(rows[1]).toMatchObject({ slipUnavailable: true, slipUrl: null })
  expect(rows[2]).toMatchObject({ telegram_payment_method: 'Cash', slipUnavailable: false, slipUrl: null })
})

test('pending bookings are still visible before the draft migration is applied', async () => {
  mock.method(globalThis, 'fetch', async (input: Request | URL | string) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.searchParams.get('select')?.includes('payment_slip_path')) {
      return Response.json({ code: '42703', message: 'payment_slip_path does not exist' }, { status: 400 })
    }
    return Response.json([{ id: 'previous', total_price: 50000 }])
  })
  const { rows, totalAmount } = await getPaymentQueue()
  expect(rows[0].id).toBe('previous')
  expect(totalAmount).toBe(50000)
})

test('queue reads pending payments oldest first and totals all response pages', async () => {
  const rows = [
    { id: 'older', total_price: 75000, requests: [{ source_channel: 'telegram' }] },
    { id: 'newer', total_price: 110000, requests: [{ source_channel: 'messenger' }] },
  ]
  const queries: URLSearchParams[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const params = url.searchParams
    queries.push(params)
    // Simulate a server with a smaller row cap than the requested page size.
    const offset = Number(params.get('offset'))
    return Response.json(rows.slice(offset, offset + 1), {
      headers: { 'Content-Range': `${offset}-${offset}/2` },
    })
  })

  const queue = await getPaymentQueue()
  expect(queries).toHaveLength(2)
  for (const params of queries) {
    expect(params.get('payment_status')).toBe('eq.pending_verification')
    expect(params.get('payment_confirmed_at')).toBe('is.null')
    expect(params.get('order')).toMatch(/^created_at\.asc/)
    expect(params.get('select')).toContain('service_requests(source_channel')
  }
  expect(queue.rows.map(row => row.id)).toEqual(['older', 'newer'])
  expect(queue.totalAmount).toBe(185000)
})

test('empty payment queue reports zero pending amount', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json([]))
  await expect(getPaymentQueue()).resolves.toEqual({ rows: [], totalAmount: 0 })
})

test('a failed queue read is not presented as zero pending payments', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json({ message: 'read failed' }, { status: 400 }))
  await expect(getPaymentQueue()).rejects.toThrow('read failed')
})
