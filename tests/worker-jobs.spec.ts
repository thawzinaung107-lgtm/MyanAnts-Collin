import { expect, test } from '@playwright/test'
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createWorkerJobs } = require('../lib/worker-jobs') as typeof import('../lib/worker-jobs')

type Row = Record<string, any> // The fake models PostgREST rows.
function fixture(now = '2026-12-01T02:45:00Z', blockCompletion = false) {
  const booking: Row = { id: 'b1', booking_number: 'MA-20261201-001', customer_id: 'c1', service_date: '2026-12-01', shift: 'morning', status: 'pending_assignment', feedback_link_token: null, customers: { id: 'c1', name: 'Customer', phone: '09123', township: 'Yangon', address: 'Street' }, services: { name: 'Cleaning', tier: 'standard', duration_hours: 3 }, booking_addons: [] }
  const tables: Record<string, Row[]> = { bookings: [booking], booking_assignments: [{ id: 'a1', worker_id: 'w1', booking_id: 'b1', assignment_status: 'offered', bookings: booking }], worker_shifts: [], ops_tasks: [] }
  class Query implements PromiseLike<any> {
    filters: ((row: Row) => boolean)[] = []; operation = 'select'; payload: Row = {}; single = false
    constructor(readonly table: string) {}
    select() { return this }
    update(payload: Row) { this.operation = 'update'; this.payload = payload; return this }
    insert(payload: Row) { this.operation = 'insert'; this.payload = payload; return this }
    eq(key: string, value: any) { this.filters.push(r => r[key] === value); return this }
    is(key: string, value: any) { this.filters.push(r => r[key] === value); return this }
    in(key: string, values: any[]) { this.filters.push(r => values.includes(r[key])); return this }
    not(key: string, _op: string, values: string) { const list = values.slice(1,-1).split(','); this.filters.push(r => !list.includes(r[key])); return this }
    order() { return this }
    maybeSingle() { this.single = true; return this }
    then(resolve: (result: any) => any, reject?: (error: any) => any) {
      try {
        let rows = tables[this.table].filter(row => this.filters.every(f => f(row)))
        if (this.operation === 'insert') { const row = { id: `row${tables[this.table].length + 1}`, ...this.payload }; tables[this.table].push(row); rows = [row] }
        if (this.operation === 'update' && this.table === 'bookings' && this.payload.status === 'completed' && blockCompletion) return Promise.resolve(resolve({ data: null, error: { message: 'SMS_GATE_BLOCKED' } }))
        if (this.operation === 'update') rows.forEach(row => Object.assign(row, this.payload))
        return Promise.resolve(resolve({ data: this.single ? rows[0] ?? null : rows, error: null }))
      } catch (e) { return Promise.reject(e).then(resolve, reject) }
    }
  }
  const db = { from: (table: string) => new Query(table) } as unknown as Parameters<typeof createWorkerJobs>[0]
  return { tables, booking, jobs: createWorkerJobs(db, () => new Date(now)) }
}

test('enforces assignment ownership', async () => {
  const { jobs, tables } = fixture()
  expect(await jobs.getWorkerJobDetail('w2', 'a1')).toBeNull()
  await expect(jobs.respondToJobOffer('w2', 'a1', 'accept')).rejects.toThrow()
  tables.booking_assignments[0].assignment_status = 'accepted'
  await expect(jobs.updateJobExecutionStep('w2', 'a1', 'complete')).rejects.toThrow()
  expect(tables.worker_shifts).toHaveLength(0)
})
test('accepts and assigns booking', async () => {
  const { jobs, tables, booking } = fixture()
  await jobs.respondToJobOffer('w1', 'a1', 'accept')
  expect(tables.booking_assignments[0].assignment_status).toBe('accepted')
  expect(booking.status).toBe('assigned')
})
test('declines and alerts operations', async () => {
  const { jobs, tables } = fixture()
  await jobs.respondToJobOffer('w1', 'a1', 'decline', 'busy')
  expect(tables.booking_assignments[0].assignment_status).toBe('rejected')
  expect(tables.ops_tasks[0]).toMatchObject({ type: 'worker_declined_job', reason: 'busy', status: 'pending' })
})
for (const [time, status] of [['2026-12-01T02:45:00Z', 'in_progress'], ['2026-12-01T02:45:01Z', 'late']]) test(`check-in ${status}`, async () => {
  const { jobs, tables } = fixture(time)
  await jobs.respondToJobOffer('w1', 'a1', 'accept')
  await jobs.updateJobExecutionStep('w1', 'a1', 'on_the_way')
  await jobs.updateJobExecutionStep('w1', 'a1', 'check_in')
  expect(tables.worker_shifts[0].status).toBe(status)
  expect(tables.worker_shifts[0].scheduled_at).toBe('2026-12-01T02:30:00.000Z')
})
test('completes only after all workers finish and generates feedback token', async () => {
  const { jobs, tables, booking } = fixture()
  await jobs.respondToJobOffer('w1', 'a1', 'accept')
  tables.booking_assignments.push({ id: 'a2', booking_id: 'b1', worker_id: 'w2', assignment_status: 'accepted', bookings: booking })
  for (const worker of ['w1', 'w2']) {
    const id = worker === 'w1' ? 'a1' : 'a2'
    await jobs.updateJobExecutionStep(worker, id, 'on_the_way')
    await jobs.updateJobExecutionStep(worker, id, 'check_in')
    await jobs.updateJobExecutionStep(worker, id, 'complete')
    if (worker === 'w1') expect(booking.status).toBe('in_progress')
  }
  expect(tables.booking_assignments.map(r => r.assignment_status)).toEqual(['completed', 'completed'])
  expect(tables.worker_shifts.every(r => r.status === 'completed')).toBe(true)
  expect(booking.status).toBe('completed')
  expect(booking.feedback_link_token).toMatch(/^MA-20261201-001-[A-F0-9]{6}$/)
})
test('issue report alerts operations', async () => {
  const { jobs, tables } = fixture()
  await jobs.respondToJobOffer('w1', 'a1', 'accept')
  await jobs.reportWorkerIssue('w1', 'a1', 'missing_supplies', 'Need supplies')
  expect(tables.ops_tasks[0]).toMatchObject({ type: 'worker_issue_report', reason: 'missing_supplies', status: 'pending' })
})
test('protects contact details before release', async () => {
  const { jobs } = fixture('2026-11-30T10:59:59Z')
  await jobs.respondToJobOffer('w1','a1','accept')
  const job = await jobs.getWorkerJobDetail('w1','a1')
  expect(job?.bookings?.customers?.phone).toBe('')
  expect(job?.bookings?.customers?.address).toBeNull()
})

test('preserves the SMS gate and permits completion retry', async () => {
  const { jobs, tables, booking } = fixture('2026-12-01T02:45:00Z', true)
  await jobs.respondToJobOffer('w1', 'a1', 'accept')
  await jobs.updateJobExecutionStep('w1', 'a1', 'on_the_way')
  await jobs.updateJobExecutionStep('w1', 'a1', 'check_in')
  await expect(jobs.updateJobExecutionStep('w1', 'a1', 'complete')).rejects.toThrow('SMS_GATE_BLOCKED')
  expect(booking.status).toBe('in_progress')
  expect(tables.booking_assignments[0].assignment_status).toBe('completed')
  await expect(jobs.updateJobExecutionStep('w1', 'a1', 'complete')).rejects.toThrow('SMS_GATE_BLOCKED')
})


test('releases navigation coordinates only after the existing address gate', async () => {
  const before = fixture('2026-11-30T10:59:59Z')
  Object.assign(before.booking, { bus_stop_name: 'Landmark', location_lat: 16.8, location_lng: 96.15 })
  await before.jobs.respondToJobOffer('w1', 'a1', 'accept')
  const hidden = await before.jobs.getWorkerJobDetail('w1', 'a1')
  expect(hidden?.bookings).toMatchObject({ bus_stop_name: 'Landmark', location_lat: null, location_lng: null })
  const after = fixture('2026-11-30T11:00:00Z')
  Object.assign(after.booking, { bus_stop_name: 'Landmark', location_lat: 16.8, location_lng: 96.15 })
  await after.jobs.respondToJobOffer('w1', 'a1', 'accept')
  const visible = await after.jobs.getWorkerJobDetail('w1', 'a1')
  expect(visible?.bookings).toMatchObject({ bus_stop_name: 'Landmark', location_lat: 16.8, location_lng: 96.15 })
})
