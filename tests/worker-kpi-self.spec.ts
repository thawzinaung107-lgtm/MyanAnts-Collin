import { test, expect } from '@playwright/test'
import { mock } from 'node:test'
import { supabaseAdmin } from '@/lib/supabase'
import { createWorkerSelfKpiService } from '@/lib/worker-kpi-self'
import { calculateWorkerKpi, DEFAULT_KPI_SETTINGS, type WorkerKpiStats } from '@/lib/kpi-engine'
import type { WorkerKpiReportRow } from '@/lib/kpi-server'

const empty: WorkerKpiStats = { completedJobs: 0, totalJobs: 0, avgRating: 0, onTimeCount: 0, lateCount: 0, noShowCount: 0, complaintCount: 0, fiveStarCount: 0 }
const row = (id: string, stats = empty): WorkerKpiReportRow => ({ ...calculateWorkerKpi(stats), stats, worker: { id, name: id, tier: 'standard', branch: 'yangon', employment_status: 'active' } })
test.afterEach(() => mock.restoreAll())

test('returns only requested worker KPI and scoped payroll', async () => {
  const urls: URL[] = []
  mock.method(globalThis, 'fetch', async (input: Request | URL | string) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    urls.push(url)
    expect(url.searchParams.get('worker_id')).toBe('eq.one')
    expect(url.searchParams.get('limit')).toBe('8')
    return Response.json([{ week_start: '2026-12-28', week_end: '2027-01-03', total_shifts: 2, total_pay: 50000, status: 'paid' }])
  })
  const report = async (id: string) => { expect(id).toBe('one'); return { period: 'this_month' as const, rows: [row('other'), row('one', { ...empty, completedJobs: 2 })], settings: DEFAULT_KPI_SETTINGS } }
  const result = await createWorkerSelfKpiService({ db: supabaseAdmin, report })('one')
  expect(result.kpi?.worker.id).toBe('one')
  expect(JSON.stringify(result)).not.toContain('other')
  expect(result.payrollRows).toHaveLength(1)
  expect(result.summary).toEqual({ totalPaidMmk: 50000, pendingMmk: 0, recentShiftsCount: 2 })
  expect(urls).toHaveLength(1)
})

test('handles no jobs and payroll errors', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json({ message: 'unavailable' }, { status: 500 }))
  const report = async () => ({ period: 'this_month' as const, rows: [row('one')], settings: DEFAULT_KPI_SETTINGS })
  const result = await createWorkerSelfKpiService({ db: supabaseAdmin, report })('one')
  expect(result.kpi?.stats.completedJobs).toBe(0)
  expect(result.payrollRows).toEqual([])
  expect(result.summary).toEqual({ totalPaidMmk: 0, pendingMmk: 0, recentShiftsCount: 0 })
})

test('does not query payroll when report authorization fails', async () => {
  let called = false
  mock.method(globalThis, 'fetch', async () => { called = true; throw new Error('unexpected request') })
  const report: typeof import('@/lib/kpi-server').getAuthenticatedWorkerKpiReport = async () => { throw new Error('Unauthorized') }
  await expect(createWorkerSelfKpiService({ db: supabaseAdmin, report })('other')).rejects.toThrow('Unauthorized')
  expect(called).toBe(false)
})
