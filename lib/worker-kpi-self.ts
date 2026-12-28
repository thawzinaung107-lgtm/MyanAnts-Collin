import { supabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedWorkerKpiReport, type KpiPeriod, type WorkerKpiReportRow } from '@/lib/kpi-server'
import type { KpiSettings } from '@/lib/kpi-engine'

export type PayrollRow = { week_start: string; week_end: string | null; total_shifts: number | null; total_pay: number | null; status: string | null }
export type SelfKpi = { kpi: WorkerKpiReportRow | null; settings: KpiSettings; payrollRows: PayrollRow[]; summary: { totalPaidMmk: number; pendingMmk: number; recentShiftsCount: number } }

export function createWorkerSelfKpiService(deps = { db: supabaseAdmin, report: getAuthenticatedWorkerKpiReport }) {
return async function getWorkerSelfKpiAndEarnings(workerId: string, period: KpiPeriod = 'this_month'): Promise<SelfKpi> {
  if (!['this_month', 'last_month', 'all_time'].includes(period)) throw new Error('Invalid period')
  // This helper verifies the worker session before any payroll query is made.
  const report = await deps.report(workerId, period)
  let payrollRows: PayrollRow[] = []
  try {
    const { data, error } = await deps.db.from('worker_payroll').select('week_start,week_end,total_shifts,total_pay,status').eq('worker_id', workerId).order('week_start', { ascending: false }).limit(8)
    if (!error && data) payrollRows = data as PayrollRow[]
  } catch { /* Payroll is optional when unavailable. */ }
  const summary = payrollRows.reduce((result, row) => {
    const amount = Number(row?.total_pay ?? 0)
    if (row?.status === 'paid') result.totalPaidMmk += amount
    else result.pendingMmk += amount
    result.recentShiftsCount += Number(row?.total_shifts ?? 0)
    return result
  }, { totalPaidMmk: 0, pendingMmk: 0, recentShiftsCount: 0 })
  return { kpi: report.rows.find(row => row?.worker?.id === workerId) ?? null, settings: report.settings, payrollRows, summary }
}

}
export const getWorkerSelfKpiAndEarnings = createWorkerSelfKpiService()
