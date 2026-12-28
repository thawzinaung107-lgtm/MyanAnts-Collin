import { getYangonMonthBounds } from '@/lib/date-helpers'
import { requireAdmin } from '@/lib/supabase-auth'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getUnifiedFeedbackRecords } from '@/lib/feedback-server'
import {
  calculateWorkerKpi,
  DEFAULT_KPI_SETTINGS,
  type KpiCustomRule,
  type KpiSettings,
  type WorkerKpiResult,
  type WorkerKpiStats,
} from '@/lib/kpi-engine'

export type KpiPeriod = 'this_month' | 'last_month' | 'all_time'

const settingColumns: Record<string, keyof KpiSettings> = {
  weight_rating: 'weightRating', weight_punctuality: 'weightPunctuality', weight_completion: 'weightCompletion', weight_complaint_free: 'weightComplaintFree',
  late_penalty_points: 'latePenaltyPoints', no_show_penalty_points: 'noShowPenaltyPoints', complaint_penalty_points: 'complaintPenaltyPoints',
  vip_eligible_min_score: 'vipEligibleMinScore', vip_eligible_min_rating: 'vipEligibleMinRating', vip_eligible_min_jobs: 'vipEligibleMinJobs',
  warning_max_score: 'warningMaxScore', warning_max_no_shows: 'warningMaxNoShows', five_star_bonus_mmk: 'fiveStarBonusMmk',
  late_deduction_mmk: 'lateDeductionMmk', no_show_deduction_mmk: 'noShowDeductionMmk',
}

async function safeSelect(table: string, select: string, workerId?: string): Promise<any[]> {
  try {
    let query = supabaseAdmin.from(table).select(select)
    if (workerId) query = query.eq(table === 'workers' ? 'id' : 'worker_id', workerId)
    const { data, error } = await query
    if (error || !data) return []
    return data
  } catch {
    return []
  }
}

async function readKpiConfig(): Promise<{ settings: KpiSettings; customRules: KpiCustomRule[] }> {
  const [settingRows, ruleRows] = await Promise.all([
    safeSelect('kpi_settings', 'key, value_num'),
    safeSelect('kpi_custom_rules', 'id, name, metric, operator, threshold, adjustment_mmk, is_active, description'),
  ])
  const settings = { ...DEFAULT_KPI_SETTINGS }
  for (const row of settingRows) {
    const key = settingColumns[String(row?.key ?? '')]
    if (key) settings[key] = Number(row?.value_num ?? settings[key]) as never
  }
  return {
    settings,
    customRules: ruleRows.map((row) => ({
      id: String(row?.id ?? ''), name: String(row?.name ?? ''), metric: row?.metric,
      operator: row?.operator, threshold: Number(row?.threshold ?? 0), adjustmentMmk: Number(row?.adjustment_mmk ?? 0),
      isActive: row?.is_active !== false, description: row?.description ?? null,
    })) as KpiCustomRule[],
  }
}

export async function getKpiConfig() {
  await requireAdmin()
  return readKpiConfig()
}

function inPeriod(dateValue: unknown, period: KpiPeriod, bounds?: { start: string; end: string }): boolean {
  if (period === 'all_time') return true
  const value = String(dateValue ?? '').slice(0, 10)
  return !!bounds && value >= bounds.start && value < bounds.end
}

export interface WorkerKpiReportRow extends WorkerKpiResult {
  worker: { id: string; name: string; tier: string; branch: string; employment_status: string }
  stats: WorkerKpiStats
}

async function buildKpiReport(period: KpiPeriod, workerId?: string): Promise<{ period: KpiPeriod; rows: WorkerKpiReportRow[]; settings: KpiSettings }> {
  const [{ settings, customRules }, workers, assignments, shifts, complaints, feedback] = await Promise.all([
    readKpiConfig(),
    safeSelect('workers', 'id, name, tier, branch, employment_status', workerId),
    safeSelect('booking_assignments', 'worker_id, booking_id, assignment_status, booking:bookings(id, service_date, status)', workerId),
    safeSelect('worker_shifts', 'worker_id, booking_id, status, scheduled_at, created_at, booking:bookings(service_date)', workerId),
    safeSelect('worker_complaints', 'worker_id, booking_id, status, created_at, booking:bookings(service_date)', workerId),
    getUnifiedFeedbackRecords(workerId),
  ])
  const bounds = period === 'all_time' ? undefined : getYangonMonthBounds(period)
  const bookingDate = (row: any) => row?.booking?.service_date ?? row?.service_date ?? row?.scheduled_at ?? row?.created_at
  const byWorker = new Map<string, WorkerKpiStats>()
  const getStats = (workerId: string): WorkerKpiStats => {
    const existing = byWorker.get(workerId)
    if (existing) return existing
    const fresh: WorkerKpiStats = { completedJobs: 0, totalJobs: 0, avgRating: 0, onTimeCount: 0, lateCount: 0, noShowCount: 0, complaintCount: 0, fiveStarCount: 0 }
    byWorker.set(workerId, fresh)
    return fresh
  }
  for (const row of assignments) {
    if (!row?.worker_id || !inPeriod(bookingDate(row), period, bounds) || row?.assignment_status === 'rejected') continue
    const stats = getStats(String(row.worker_id))
    stats.totalJobs += 1
    if (row?.assignment_status === 'completed' || row?.booking?.status === 'completed') stats.completedJobs += 1
    if (row?.assignment_status === 'no_show') stats.noShowCount += 1
  }
  for (const row of shifts) {
    if (!row?.worker_id || !inPeriod(bookingDate(row), period, bounds)) continue
    const stats = getStats(String(row.worker_id))
    if (row?.status === 'no_show') stats.noShowCount += 1
    else if (row?.status === 'late') stats.lateCount += 1
    else if (row?.status === 'arrived' || row?.status === 'completed') stats.onTimeCount += 1
  }
  for (const row of complaints) {
    if (!row?.worker_id || !inPeriod(bookingDate(row), period, bounds) || row?.status === 'dismissed') continue
    getStats(String(row.worker_id)).complaintCount += 1
  }
  const feedbackByWorker = new Map<string, { total: number; five: number }>()
  for (const row of feedback) {
    if (!row?.worker_id || !inPeriod(row?.submitted_at, period, bounds)) continue
    const current = feedbackByWorker.get(row.worker_id) ?? { total: 0, five: 0 }
    current.total += 1
    if (row.rating === 5) current.five += 1
    feedbackByWorker.set(row.worker_id, current)
  }
  const rows = workers.map((worker) => {
    const stats = getStats(String(worker?.id ?? ''))
    const feedbackStats = feedbackByWorker.get(String(worker?.id ?? '')) ?? { total: 0, five: 0 }
    stats.avgRating = feedbackStats.total ? feedback.filter((row) => row?.worker_id === worker?.id && inPeriod(row?.submitted_at, period, bounds)).reduce((sum, row) => sum + Number(row?.rating ?? 0), 0) / feedbackStats.total : 0
    stats.fiveStarCount = feedbackStats.five
    return {
      ...calculateWorkerKpi(stats, settings, customRules),
      worker: { id: String(worker?.id ?? ''), name: String(worker?.name ?? ''), tier: String(worker?.tier ?? 'standard'), branch: String(worker?.branch ?? ''), employment_status: String(worker?.employment_status ?? 'active') },
      stats,
    }
  }).sort((a, b) => b.totalScore - a.totalScore)
  return { period, rows, settings }
}

export async function getWorkersKpiReport(period: KpiPeriod) {
  await requireAdmin()
  return buildKpiReport(period)
}

export async function getAuthenticatedWorkerKpiReport(workerId: string, period: KpiPeriod) {
  const worker = await getAuthenticatedWorker()
  if (!worker || worker.id !== workerId) throw new Error('Unauthorized')
  return buildKpiReport(period, workerId)
}
