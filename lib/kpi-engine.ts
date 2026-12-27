export type KpiGrade = 'vip_eligible' | 'good' | 'needs_attention' | 'warning'

export type KpiMetric =
  | 'completed_jobs'
  | 'avg_rating'
  | 'on_time_rate'
  | 'complaints'
  | 'no_shows'
  | 'kpi_score'
  | 'five_star_count'

export type KpiOperator = '>=' | '<=' | '>' | '<' | '=='

export interface WorkerKpiStats {
  completedJobs: number
  totalJobs: number
  avgRating: number
  onTimeCount: number
  lateCount: number
  noShowCount: number
  complaintCount: number
  fiveStarCount: number
}

export interface KpiSettings {
  weightRating: number
  weightPunctuality: number
  weightCompletion: number
  weightComplaintFree: number
  latePenaltyPoints: number
  noShowPenaltyPoints: number
  complaintPenaltyPoints: number
  vipEligibleMinScore: number
  vipEligibleMinRating: number
  vipEligibleMinJobs: number
  warningMaxScore: number
  warningMaxNoShows: number
  fiveStarBonusMmk: number
  lateDeductionMmk: number
  noShowDeductionMmk: number
}

export interface KpiCustomRule {
  id: string
  name: string
  metric: KpiMetric
  operator: KpiOperator
  threshold: number
  adjustmentMmk: number
  isActive: boolean
  description?: string | null
}

export interface KpiBreakdown {
  ratingScore: number
  punctualityScore: number
  completionScore: number
  complaintFreeScore: number
  weightedRating: number
  weightedPunctuality: number
  weightedCompletion: number
  weightedComplaintFree: number
  penaltyPoints: number
  onTimeRate: number
  completionRate: number
  complaintFreeRate: number
}

export interface WorkerKpiResult {
  totalScore: number
  grade: KpiGrade
  breakdown: KpiBreakdown
  bonusMmk: number
  deductionMmk: number
  netAdjustmentMmk: number
  matchedCustomRules: KpiCustomRule[]
}

export const DEFAULT_KPI_SETTINGS: KpiSettings = {
  weightRating: 40,
  weightPunctuality: 25,
  weightCompletion: 20,
  weightComplaintFree: 15,
  latePenaltyPoints: 5,
  noShowPenaltyPoints: 20,
  complaintPenaltyPoints: 15,
  vipEligibleMinScore: 90,
  vipEligibleMinRating: 4.7,
  vipEligibleMinJobs: 10,
  warningMaxScore: 65,
  warningMaxNoShows: 2,
  fiveStarBonusMmk: 0,
  lateDeductionMmk: 0,
  noShowDeductionMmk: 0,
}

export function validateKpiWeights(settings: Pick<KpiSettings, 'weightRating' | 'weightPunctuality' | 'weightCompletion' | 'weightComplaintFree'>): boolean {
  return settings.weightRating + settings.weightPunctuality + settings.weightCompletion + settings.weightComplaintFree === 100
}

export function assertValidKpiWeights(settings: Pick<KpiSettings, 'weightRating' | 'weightPunctuality' | 'weightCompletion' | 'weightComplaintFree'>): void {
  if (!validateKpiWeights(settings)) throw new Error('KPI weights must sum to 100')
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0))
}

function matches(value: number, operator: KpiOperator, threshold: number): boolean {
  if (operator === '>=') return value >= threshold
  if (operator === '<=') return value <= threshold
  if (operator === '>') return value > threshold
  if (operator === '<') return value < threshold
  return value === threshold
}

export function calculateWorkerKpi(
  rawStats: WorkerKpiStats,
  rawSettings: KpiSettings = DEFAULT_KPI_SETTINGS,
  customRules: KpiCustomRule[] = [],
): WorkerKpiResult {
  const stats: WorkerKpiStats = {
    completedJobs: Math.max(0, Number(rawStats?.completedJobs ?? 0)),
    totalJobs: Math.max(0, Number(rawStats?.totalJobs ?? 0)),
    avgRating: clamp(Number(rawStats?.avgRating ?? 0), 0, 5),
    onTimeCount: Math.max(0, Number(rawStats?.onTimeCount ?? 0)),
    lateCount: Math.max(0, Number(rawStats?.lateCount ?? 0)),
    noShowCount: Math.max(0, Number(rawStats?.noShowCount ?? 0)),
    complaintCount: Math.max(0, Number(rawStats?.complaintCount ?? 0)),
    fiveStarCount: Math.max(0, Number(rawStats?.fiveStarCount ?? 0)),
  }
  const settings = { ...DEFAULT_KPI_SETTINGS, ...rawSettings }
  assertValidKpiWeights(settings)

  const onTimeDenominator = stats.onTimeCount + stats.lateCount + stats.noShowCount
  const onTimeRate = onTimeDenominator > 0 ? stats.onTimeCount / onTimeDenominator : 0
  const completionRate = stats.totalJobs > 0 ? stats.completedJobs / stats.totalJobs : 0
  const complaintFreeRate = stats.completedJobs > 0
    ? Math.max(0, (stats.completedJobs - stats.complaintCount) / stats.completedJobs)
    : 0
  const ratingScore = clamp(stats.avgRating * 20)
  const punctualityScore = clamp(onTimeRate * 100)
  const completionScore = clamp(completionRate * 100)
  const complaintFreeScore = clamp(complaintFreeRate * 100)
  const penaltyPoints =
    stats.lateCount * settings.latePenaltyPoints +
    stats.noShowCount * settings.noShowPenaltyPoints +
    stats.complaintCount * settings.complaintPenaltyPoints
  const weightedScore =
    (ratingScore * settings.weightRating +
      punctualityScore * settings.weightPunctuality +
      completionScore * settings.weightCompletion +
      complaintFreeScore * settings.weightComplaintFree) / 100
  const totalScore = Number(clamp(weightedScore - penaltyPoints).toFixed(2))

  const metricValues: Record<KpiMetric, number> = {
    completed_jobs: stats.completedJobs,
    avg_rating: stats.avgRating,
    on_time_rate: onTimeRate * 100,
    complaints: stats.complaintCount,
    no_shows: stats.noShowCount,
    kpi_score: totalScore,
    five_star_count: stats.fiveStarCount,
  }
  const matchedCustomRules = customRules.filter((rule) =>
    rule?.isActive !== false && matches(metricValues[rule.metric], rule.operator, Number(rule.threshold)),
  )
  const baseBonus = stats.fiveStarCount * settings.fiveStarBonusMmk
  const baseDeduction = stats.lateCount * settings.lateDeductionMmk + stats.noShowCount * settings.noShowDeductionMmk
  const customBonus = matchedCustomRules.reduce((sum, rule) => sum + Math.max(0, Number(rule.adjustmentMmk)), 0)
  const customDeduction = matchedCustomRules.reduce((sum, rule) => sum + Math.max(0, -Number(rule.adjustmentMmk)), 0)
  const bonusMmk = Math.round(baseBonus + customBonus)
  const deductionMmk = Math.round(baseDeduction + customDeduction)

  let grade: KpiGrade
  if (totalScore <= settings.warningMaxScore || stats.noShowCount > settings.warningMaxNoShows) {
    grade = 'warning'
  } else if (
    totalScore >= settings.vipEligibleMinScore &&
    stats.avgRating >= settings.vipEligibleMinRating &&
    stats.completedJobs >= settings.vipEligibleMinJobs
  ) {
    grade = 'vip_eligible'
  } else if (totalScore >= 80) {
    grade = 'good'
  } else {
    grade = 'needs_attention'
  }

  return {
    totalScore,
    grade,
    breakdown: {
      ratingScore: Number(ratingScore.toFixed(2)),
      punctualityScore: Number(punctualityScore.toFixed(2)),
      completionScore: Number(completionScore.toFixed(2)),
      complaintFreeScore: Number(complaintFreeScore.toFixed(2)),
      weightedRating: Number((ratingScore * settings.weightRating / 100).toFixed(2)),
      weightedPunctuality: Number((punctualityScore * settings.weightPunctuality / 100).toFixed(2)),
      weightedCompletion: Number((completionScore * settings.weightCompletion / 100).toFixed(2)),
      weightedComplaintFree: Number((complaintFreeScore * settings.weightComplaintFree / 100).toFixed(2)),
      penaltyPoints: Number(penaltyPoints.toFixed(2)),
      onTimeRate: Number((onTimeRate * 100).toFixed(2)),
      completionRate: Number((completionRate * 100).toFixed(2)),
      complaintFreeRate: Number((complaintFreeRate * 100).toFixed(2)),
    },
    bonusMmk,
    deductionMmk,
    netAdjustmentMmk: bonusMmk - deductionMmk,
    matchedCustomRules,
  }
}
