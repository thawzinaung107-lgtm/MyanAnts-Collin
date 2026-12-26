import { test, expect } from '@playwright/test'
import { mock } from 'node:test'
import { supabaseAdmin } from '@/lib/supabase'
import { countAvailableWorkers } from '@/lib/booking-engine'
import { conflicts, monday, toGrid, validDate, type ScheduleRow } from '@/app/admin/worker-schedule/schedule'
import { saveWeek, type Change } from '@/app/admin/worker-schedule/store'

test.afterEach(() => mock.restoreAll())

const start = '2026-12-28'
const legacy = { id: 'old', worker_id: 'one', available_days: ['mon', 'sun'], available_shifts: ['morning', 'noon'] }
const change: Change = { workerId: 'one', before: toGrid([legacy]).one, after: ['mon-morning', 'sun-noon'] }

test('Monday through Sunday stays in one week across the year boundary', () => {
  expect(monday(start)).toBe(start)
  expect(monday('2027-01-03')).toBe(start)
  expect(monday('2027-01-04')).toBe('2027-01-04')
  expect(validDate('2027-02-29')).toBe(false)
  expect(validDate('2028-02-29')).toBe(true)
  expect(toGrid([legacy, legacy]).one).toEqual(['mon-morning', 'mon-noon', 'sun-morning', 'sun-noon'])
})

function database(rows: ScheduleRow[], failWrite = false) {
  const writes: ScheduleRow[][] = []
  const queries: URLSearchParams[] = []
  mock.method(globalThis, 'fetch', async (input: Request | URL | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const table = url.pathname.split('/').pop()
    const params = url.searchParams
    queries.push(params)
    if (table === 'workers') return Response.json([{ id: 'one' }])
    if (table === 'booking_assignments') return Response.json([
      { worker_id: 'one', booking: { booking_number: 'B1', service_date: start, shift: 'noon', status: 'assigned' } },
      { worker_id: 'one', booking: [{ booking_number: 'B2', service_date: '2027-01-03', shift: 'full_day', status: 'assigned' }] },
    ])
    if (table !== 'worker_schedules') throw new Error('Unexpected endpoint')
    if (init?.method === 'POST') {
      const updates = JSON.parse(String(init.body)) as ScheduleRow[]
      writes.push(updates)
      if (failWrite) return Response.json({ message: 'failed' }, { status: 400 })
      rows = [...rows.filter(r => !updates.some(u => u.id === r.id)), ...updates]
      return new Response(null, { status: 201 })
    }
    return Response.json(rows.filter(row =>
      (!params.has('available_days') || params.get('available_days') === 'cs.{mon}' && row.available_days.includes('mon')) &&
      (!params.has('available_shifts') || row.available_shifts.some(s => params.get('available_shifts') === `cs.{${s}}`))
    ))
  })
  return { writes, queries }
}

test('mixed days survive bot reads, conflicting assignments warn without blocking, and clearing removes all slots', async () => {
  const { writes, queries } = database([legacy])
  const result = await saveWeek(supabaseAdmin, start, [change])
  if (result.error) throw new Error(result.error)
  expect(writes).toHaveLength(1)
  expect(writes[0][0]).toMatchObject({ id: 'old', week_start: start, available_days: ['mon'], available_shifts: ['morning'] })
  expect(writes[0][1]).toMatchObject({ week_start: start, available_days: ['sun'], available_shifts: ['noon'] })
  expect(queries.some(q => q.get('booking.service_date') === 'gte.2026-12-28' &&
    q.getAll('booking.service_date').includes('lte.2027-01-03') && q.get('assignment_status') === 'in.(offered,accepted)' &&
    q.get('booking.status') === 'not.in.(completed,cancelled)')).toBe(true)
  expect(conflicts(start, result.assignments, { one: change.before })).toEqual([])
  expect(conflicts(start, result.assignments, result.saved).map(a => a.number)).toEqual(['B1', 'B2'])
  expect(await countAvailableWorkers(start, 'morning', 'standard')).toBe(1)
  expect(await countAvailableWorkers(start, 'noon', 'standard')).toBe(0)
  await saveWeek(supabaseAdmin, start, [{ workerId: 'one', before: change.after, after: [] }])
  expect(writes[1].map(r => r.id)).toEqual(writes[0].map(r => r.id))
  expect(toGrid(writes[1]).one).toEqual([])
})

test('copy creates independent target rows and repeat saves reuse their IDs', async () => {
  const { writes } = database([])
  const copy: Change = { workerId: 'one', before: [], after: toGrid([legacy]).one }
  await saveWeek(supabaseAdmin, start, [copy])
  await saveWeek(supabaseAdmin, start, [copy])
  expect(writes[0].every(r => r.id !== legacy.id)).toBe(true)
  expect(writes[1].map(r => r.id)).toEqual(writes[0].map(r => r.id))
  expect(toGrid(writes[1]).one.sort()).toEqual(copy.after.sort())
})

test('invalid or stale edits cannot overwrite a saved week', async () => {
  const { writes } = database([legacy])
  for (const edit of [{ ...change, before: [] }, { ...change, workerId: 'missing' }, { ...change, after: ['fri-night'] }]) {
    expect((await saveWeek(supabaseAdmin, start, [edit as Change])).error).toBeTruthy()
  }
  expect(writes).toEqual([])
})

test('a failed upsert is never reported as saved', async () => {
  database([legacy], true)
  await expect(saveWeek(supabaseAdmin, start, [change])).rejects.toThrow('သိမ်းမရပါ')
})
