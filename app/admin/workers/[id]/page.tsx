export const dynamic = 'force-dynamic'

import { supabaseRead } from '@/lib/supabase'
import WorkerDetailClient from './WorkerDetailClient'
import { getUnifiedFeedbackRecords } from '@/lib/feedback-server'
import { getWorkersKpiReport } from '@/lib/kpi-server'
import { hasWorkerPin } from '@/lib/worker-auth'

export default async function WorkerDetailPage({ params }: { params: { id: string } }) {
  const workerId = params?.id
  if (!workerId) {
    return <div className="p-6 text-sm text-zinc-500">Worker ID မတွေ့ပါ</div>
  }

  const { data: worker, error: workerError } = await supabaseRead
    .from('workers')
    .select('*')
    .eq('id', workerId)
    .maybeSingle()

  const unifiedFeedback = workerError ? [] : await getUnifiedFeedbackRecords(workerId)
  const kpiReport = await getWorkersKpiReport('all_time')
  const kpi = kpiReport.rows.find((row) => row.worker.id === workerId) ?? null
  const hasPin = worker ? await hasWorkerPin(worker?.id) : false

  const { data: shiftRows } = await supabaseRead
    .from('worker_shifts')
    .select('id, worker_id, booking_id, actual_hours, base_pay, bonus, fines, total_earning, status, created_at')
    .eq('worker_id', workerId)
    .order('created_at', { ascending: false })
    .limit(20)

  const { data: complaintRows } = await supabaseRead
    .from('worker_complaints')
    .select('id, worker_id, booking_id, level, description, fine, status, action_taken, created_at')
    .eq('worker_id', workerId)
    .order('created_at', { ascending: false })

  const { data: recentBookingRows } = await supabaseRead
    .from('booking_assignments')
    .select('booking_id, booking:bookings(id, booking_number, service_date)')
    .eq('worker_id', workerId)
    .order('created_at', { ascending: false })
    .limit(20)

  const recentBookings = (recentBookingRows ?? [])
    .map((r: any) => ({
      id: r?.booking?.id ?? r?.booking_id,
      booking_number: r?.booking?.booking_number ?? '—',
      service_date: r?.booking?.service_date ?? null,
    }))
    .filter((b: any) => !!b?.id)

  const openComplaints = (complaintRows ?? []).filter((c: any) => (c?.status ?? 'open') !== 'resolved').length

  return (
    <WorkerDetailClient
      worker={(worker as any) ?? null}
      feedbackRows={(unifiedFeedback as any[]) ?? []}
      shiftRows={(shiftRows as any[]) ?? []}
      complaintRows={(complaintRows as any[]) ?? []}
      recentBookings={(recentBookings as any[]) ?? []}
      openComplaints={openComplaints}
      kpi={kpi}
      hasPin={hasPin}
    />
  )
}
