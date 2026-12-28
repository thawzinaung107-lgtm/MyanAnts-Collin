import { test, expect } from '@playwright/test'
import { mock } from 'node:test'
import { supabaseAdmin } from '@/lib/supabase'
import { createWorkerScheduleSelf, getYangonWeekDates, type ScheduleEntry } from '@/lib/worker-schedule-self'
import { toGrid, type ScheduleRow } from '@/app/admin/worker-schedule/schedule'

const now = new Date('2026-12-27T18:00:00Z')
const start = '2026-12-28'
const dates = getYangonWeekDates(0, now).dates
const entries: ScheduleEntry[] = dates.map((date, index) => ({ date, availability: (['morning', 'afternoon', 'full_day', 'off', 'off', 'off', 'off'] as const)[index] }))

test.afterEach(() => mock.restoreAll())

test('calculates Yangon weeks across midnight and year boundary', () => {
  expect(getYangonWeekDates(0, new Date('2026-12-27T17:29:59Z'))).toMatchObject({ weekStart: '2026-12-21', weekEnd: '2026-12-27' })
  expect(getYangonWeekDates(0, now)).toEqual({ weekStart: start, weekEnd: '2027-01-03', dates })
  expect(getYangonWeekDates(1, now)).toMatchObject({ weekStart: '2027-01-04', weekEnd: '2027-01-10' })
})

function database(initial: ScheduleRow[] = [], active = true) {
  let rows = initial
  const writes: any[] = []
  const queries: URL[] = []
  mock.method(globalThis, 'fetch', async (input: Request | URL | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    queries.push(url)
    if (url.pathname.endsWith('/workers')) return Response.json(active ? { id: 'one' } : null)
    if (!url.pathname.endsWith('/worker_schedules')) throw new Error('Unexpected request')
    if (init?.method === 'POST') {
      const updates = JSON.parse(String(init.body))
      writes.push(updates)
      rows = [...rows.filter(row => !updates.some((update: ScheduleRow) => update.id === row.id)), ...updates]
      return new Response(null, { status: 201 })
    }
    return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json', 'Content-Range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` } })
  })
  return { writes, queries }
}

test('saves per-shift rows compatible with admin and normalizes legacy rows', async () => {
  const { writes, queries } = database([{ id: 'old', worker_id: 'one', available_days: ['mon','sun'], available_shifts: ['morning','noon'] }])
  const service = createWorkerScheduleSelf(supabaseAdmin, () => now)
  const existing = await service.getWorkerWeeklySchedule('one')
  expect(existing.entries[0].availability).toBe('full_day')
  expect(existing.entries[6].availability).toBe('full_day')
  await service.saveWorkerWeeklySchedule('one', start, entries)
  expect(writes[0][0]).toMatchObject({ id: 'old', worker_id: 'one', week_start: start, available_days: ['mon','wed'], available_shifts: ['morning'] })
  expect(writes[0][1]).toMatchObject({ worker_id: 'one', week_start: start, available_days: ['tue','wed'], available_shifts: ['noon'] })
  expect(toGrid(writes[0]).one).toEqual(['mon-morning', 'wed-morning', 'tue-noon', 'wed-noon'])
  expect((await service.getWorkerWeeklySchedule('one')).entries.map(entry => entry.availability)).toEqual(entries.map(entry => entry.availability))
  expect(queries.filter(q => q.pathname.endsWith('/worker_schedules') && !q.searchParams.has('on_conflict')).every(q => q.searchParams.get('worker_id') === 'eq.one' && q.searchParams.get('week_start') === `eq.${start}`)).toBe(true)
})

test('rejects invalid dates, entries, and inactive workers', async () => {
  const { writes } = database([], false)
  const service = createWorkerScheduleSelf(supabaseAdmin, () => now)
  for (const week of ['2026-12-29', '2026-12-21', '2027-02-29']) await expect(service.saveWorkerWeeklySchedule('one', week, entries)).rejects.toThrow()
  await expect(service.saveWorkerWeeklySchedule('one', start, entries.map((entry, i) => i ? entry : { ...entry, availability: 'night' as ScheduleEntry['availability'] }))).rejects.toThrow()
  await expect(service.saveWorkerWeeklySchedule('one', start, [...entries.slice(0, 6), entries[0]])).rejects.toThrow()
  await expect(service.saveWorkerWeeklySchedule('one', start, entries)).rejects.toThrow()
  expect(writes).toHaveLength(0)
})
