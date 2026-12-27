'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getKpiConfig, getWorkersKpiReport, type KpiPeriod } from '@/lib/kpi-server'
import { assertValidKpiWeights, type KpiCustomRule, type KpiSettings } from '@/lib/kpi-engine'

const settingKeys: Record<keyof KpiSettings, string> = {
  weightRating: 'weight_rating', weightPunctuality: 'weight_punctuality', weightCompletion: 'weight_completion', weightComplaintFree: 'weight_complaint_free',
  latePenaltyPoints: 'late_penalty_points', noShowPenaltyPoints: 'no_show_penalty_points', complaintPenaltyPoints: 'complaint_penalty_points',
  vipEligibleMinScore: 'vip_eligible_min_score', vipEligibleMinRating: 'vip_eligible_min_rating', vipEligibleMinJobs: 'vip_eligible_min_jobs',
  warningMaxScore: 'warning_max_score', warningMaxNoShows: 'warning_max_no_shows', fiveStarBonusMmk: 'five_star_bonus_mmk',
  lateDeductionMmk: 'late_deduction_mmk', noShowDeductionMmk: 'no_show_deduction_mmk',
}

export async function getKpiReportAction(period: KpiPeriod) {
  await requireAdmin()
  return getWorkersKpiReport(period)
}

export async function getKpiConfigAction() {
  await requireAdmin()
  return getKpiConfig()
}

export async function updateKpiSettingsAction(settings: KpiSettings) {
  await requireAdmin()
  assertValidKpiWeights(settings)
  const rows = Object.entries(settingKeys).map(([property, key]) => ({ key, value_num: Number(settings[property as keyof KpiSettings]) }))
  const { error } = await supabaseAdmin.from('kpi_settings').upsert(rows, { onConflict: 'key' })
  if (error) throw new Error(error.message)
  revalidatePath('/admin/workers')
  return { success: true }
}

function validateRule(rule: Partial<KpiCustomRule>) {
  if (!rule.name?.trim() || !rule.metric || !rule.operator || !Number.isFinite(Number(rule.threshold)) || !Number.isFinite(Number(rule.adjustmentMmk))) {
    throw new Error('Complete all KPI rule fields')
  }
}

export async function createKpiRuleAction(input: Omit<KpiCustomRule, 'id'>) {
  await requireAdmin()
  validateRule(input)
  const { data, error } = await supabaseAdmin.from('kpi_custom_rules').insert({
    name: input.name.trim(), metric: input.metric, operator: input.operator, threshold: Number(input.threshold), adjustment_mmk: Math.trunc(Number(input.adjustmentMmk)), is_active: input.isActive !== false, description: input.description?.trim() || null,
  }).select('id, name, metric, operator, threshold, adjustment_mmk, is_active, description').maybeSingle()
  if (error) throw new Error(error.message)
  revalidatePath('/admin/workers')
  return data
}

export async function updateKpiRuleAction(id: string, input: Partial<Omit<KpiCustomRule, 'id'>>) {
  await requireAdmin()
  if (!id) throw new Error('Rule ID required')
  validateRule(input)
  const { error } = await supabaseAdmin.from('kpi_custom_rules').update({
    name: input.name?.trim(), metric: input.metric, operator: input.operator, threshold: Number(input.threshold), adjustment_mmk: Math.trunc(Number(input.adjustmentMmk)), is_active: input.isActive !== false, description: input.description?.trim() || null, updated_at: new Date().toISOString(),
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/workers')
  return { success: true }
}

export async function toggleKpiRuleAction(id: string, isActive: boolean) {
  await requireAdmin()
  const { error } = await supabaseAdmin.from('kpi_custom_rules').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/workers')
  return { success: true }
}

export async function deleteKpiRuleAction(id: string) {
  await requireAdmin()
  const { error } = await supabaseAdmin.from('kpi_custom_rules').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/workers')
  return { success: true }
}
