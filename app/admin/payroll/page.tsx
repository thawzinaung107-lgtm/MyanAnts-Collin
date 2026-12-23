export const dynamic = 'force-dynamic'

import { supabaseRead } from '@/lib/supabase'
import PayrollClient from './PayrollClient'

function getWeekStart(date: Date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: { week_start?: string }
}) {
  const weekStart = searchParams?.week_start || getWeekStart(new Date())

  const { data: payrollRows } = await supabaseRead
    .from('worker_payroll')
    .select('id, worker_id, week_start, week_end, total_shifts, total_hours, base_pay, overtime_pay, travel_allowance, bonus, fines, deductions, total_pay, avg_rating, status, payment_method, payment_ref, paid_at, worker:workers(id, name, payment_method, payment_account)')
    .eq('week_start', weekStart)
    .order('total_pay', { ascending: false })

  return (
    <div className="min-h-screen bg-gray-50">
      <PayrollClient initialWeekStart={weekStart} initialRows={(payrollRows ?? []) as any[]} />
    </div>
  )
}
