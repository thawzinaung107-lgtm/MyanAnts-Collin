'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase'

const PAYMENT_METHODS = ['KBZPay', 'WavePay', 'CB Pay', 'Bank'] as const

function weekRangeToIso(weekStart: string) {
  const start = new Date(`${weekStart}T00:00:00+06:30`)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return { startIso: start.toISOString(), endIso: end.toISOString(), weekEnd: end.toISOString().split('T')[0] }
}

export async function generatePayrollAction(weekStart: string) {
  await requireAdmin()
  if (!weekStart) throw new Error('weekStart is required')
  const { startIso, endIso, weekEnd } = weekRangeToIso(weekStart)

  const { data: shifts, error: shiftErr } = await supabaseAdmin
    .from('worker_shifts')
    .select('worker_id, actual_hours, base_pay, overtime_pay, travel_allowance, bonus, fines, deductions')
    .gte('created_at', startIso)
    .lte('created_at', endIso)

  if (shiftErr) throw new Error(`Failed to load shifts: ${shiftErr.message}`)
  const grouped = new Map<string, {
    total_shifts: number
    total_hours: number
    base_pay: number
    overtime_pay: number
    travel_allowance: number
    bonus: number
    fines: number
    deductions: number
  }>()

  for (const row of shifts ?? []) {
    const workerId = row?.worker_id
    if (!workerId) continue
    const cur = grouped.get(workerId) ?? {
      total_shifts: 0,
      total_hours: 0,
      base_pay: 0,
      overtime_pay: 0,
      travel_allowance: 0,
      bonus: 0,
      fines: 0,
      deductions: 0,
    }
    cur.total_shifts += 1
    cur.total_hours += Number(row?.actual_hours ?? 0)
    cur.base_pay += Number(row?.base_pay ?? 0)
    cur.overtime_pay += Number(row?.overtime_pay ?? 0)
    cur.travel_allowance += Number(row?.travel_allowance ?? 0)
    cur.bonus += Number(row?.bonus ?? 0)
    cur.fines += Number(row?.fines ?? 0)
    cur.deductions += Number((row as any)?.deductions ?? 0)
    grouped.set(workerId, cur)
  }

  const workerIds = Array.from(grouped.keys())
  let avgMap = new Map<string, number>()
  if (workerIds.length > 0) {
    const { data: feedbackRows } = await supabaseAdmin
      .from('worker_feedback')
      .select('worker_id, rating')
      .in('worker_id', workerIds)
      .gte('created_at', startIso)
      .lte('created_at', endIso)
    const agg = new Map<string, { sum: number; count: number }>()
    for (const fb of feedbackRows ?? []) {
      const workerId = fb?.worker_id
      if (!workerId) continue
      const prev = agg.get(workerId) ?? { sum: 0, count: 0 }
      prev.sum += Number(fb?.rating ?? 0)
      prev.count += 1
      agg.set(workerId, prev)
    }
    avgMap = new Map(
      Array.from(agg.entries()).map(([id, v]) => [id, v.count > 0 ? Number((v.sum / v.count).toFixed(2)) : 0])
    )
  }

  const upsertRows = workerIds.map((workerId) => {
    const g = grouped.get(workerId)!
    const total_pay = g.base_pay + g.overtime_pay + g.travel_allowance + g.bonus - g.fines - g.deductions
    return {
      worker_id: workerId,
      week_start: weekStart,
      week_end: weekEnd,
      total_shifts: g.total_shifts,
      total_hours: g.total_hours,
      base_pay: g.base_pay,
      overtime_pay: g.overtime_pay,
      travel_allowance: g.travel_allowance,
      bonus: g.bonus,
      fines: g.fines,
      deductions: g.deductions,
      total_pay,
      avg_rating: avgMap.get(workerId) ?? 0,
      status: 'pending',
      updated_at: new Date().toISOString(),
    }
  })

  if (upsertRows.length > 0) {
    const { error: upsertErr } = await supabaseAdmin
      .from('worker_payroll')
      .upsert(upsertRows as any, { onConflict: 'worker_id,week_start' })
    if (upsertErr) throw new Error(`Failed to upsert payroll: ${upsertErr.message}`)
  }

  revalidatePath('/admin/payroll')
  return { generated: upsertRows.length }
}

export async function approvePayrollAction(payrollId: string) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('worker_payroll')
    .update({ status: 'approved', updated_at: new Date().toISOString() } as any)
    .eq('id', payrollId)
    .eq('status', 'pending')
  if (error) throw new Error(`Approve failed: ${error.message}`)
  revalidatePath('/admin/payroll')
}

export async function markPayrollPaidAction(payrollId: string, paymentMethod: string, paymentRef?: string) {
  await requireAdmin()
  if (!PAYMENT_METHODS.includes(paymentMethod as any)) throw new Error('Invalid payment method')
  const now = new Date().toISOString()
  const { error } = await supabaseAdmin
    .from('worker_payroll')
    .update({
      status: 'paid',
      payment_method: paymentMethod,
      payment_ref: paymentRef?.trim() || null,
      paid_at: now,
      updated_at: now,
    } as any)
    .eq('id', payrollId)
    .eq('status', 'approved')
  if (error) throw new Error(`Mark paid failed: ${error.message}`)
  revalidatePath('/admin/payroll')
}
