import { expect, test } from '@playwright/test'
import { mock } from 'node:test'
import { getPaymentQueue } from '@/app/admin/payment-queue/queue'

test.afterEach(() => mock.restoreAll())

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
