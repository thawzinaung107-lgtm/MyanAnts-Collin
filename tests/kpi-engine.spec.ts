import { test, expect } from '@playwright/test'
import {
  assertValidKpiWeights,
  calculateWorkerKpi,
  DEFAULT_KPI_SETTINGS,
  validateKpiWeights,
} from '../lib/kpi-engine'

test.describe('KPI engine', () => {
  test('calculates weighted score and clamps to 0–100', () => {
    const result = calculateWorkerKpi({ completedJobs: 10, totalJobs: 10, avgRating: 5, onTimeCount: 10, lateCount: 0, noShowCount: 0, complaintCount: 0, fiveStarCount: 10 }, DEFAULT_KPI_SETTINGS)
    expect(result.totalScore).toBe(100)
    const low = calculateWorkerKpi({ completedJobs: 0, totalJobs: 10, avgRating: 0, onTimeCount: 0, lateCount: 10, noShowCount: 3, complaintCount: 5, fiveStarCount: 0 }, DEFAULT_KPI_SETTINGS)
    expect(low.totalScore).toBe(0)
  })

  test('applies point penalties and assigns warning or VIP grades', () => {
    const vip = calculateWorkerKpi({ completedJobs: 10, totalJobs: 10, avgRating: 5, onTimeCount: 10, lateCount: 0, noShowCount: 0, complaintCount: 0, fiveStarCount: 10 }, DEFAULT_KPI_SETTINGS)
    expect(vip.grade).toBe('vip_eligible')
    const warning = calculateWorkerKpi({ completedJobs: 3, totalJobs: 5, avgRating: 2, onTimeCount: 1, lateCount: 2, noShowCount: 2, complaintCount: 2, fiveStarCount: 0 }, DEFAULT_KPI_SETTINGS)
    expect(warning.grade).toBe('warning')
    expect(warning.breakdown.penaltyPoints).toBe(80)
  })

  test('matches custom rules and totals bonuses and deductions', () => {
    const result = calculateWorkerKpi(
      { completedJobs: 10, totalJobs: 10, avgRating: 5, onTimeCount: 10, lateCount: 1, noShowCount: 0, complaintCount: 0, fiveStarCount: 2 },
      { ...DEFAULT_KPI_SETTINGS, fiveStarBonusMmk: 1000, lateDeductionMmk: 500 },
      [
        { id: 'bonus', name: 'Jobs bonus', metric: 'completed_jobs', operator: '>=', threshold: 10, adjustmentMmk: 3000, isActive: true },
        { id: 'deduction', name: 'Late deduction', metric: 'on_time_rate', operator: '<', threshold: 100, adjustmentMmk: -1200, isActive: true },
      ],
    )
    expect(result.bonusMmk).toBe(5000)
    expect(result.deductionMmk).toBe(1700)
    expect(result.netAdjustmentMmk).toBe(3300)
    expect(result.matchedCustomRules).toHaveLength(2)
  })

  test('rejects weights whose sum is not exactly 100', () => {
    expect(validateKpiWeights({ ...DEFAULT_KPI_SETTINGS, weightRating: 41 })).toBe(false)
    expect(() => assertValidKpiWeights({ ...DEFAULT_KPI_SETTINGS, weightRating: 41 })).toThrow()
    expect(validateKpiWeights(DEFAULT_KPI_SETTINGS)).toBe(true)
  })
})
