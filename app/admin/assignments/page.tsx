// Force this page to always server-render on demand.
export const dynamic = 'force-dynamic'

import { supabaseRead } from '@/lib/supabase'
import AssignmentsClient from './AssignmentsClient'
import type { ActiveWorker } from '../actions'

export type PackageWorkerRow = {
  package_id: string
  worker_id: string
}

// ── Joined row type for this page ─────────────────────────────────────────────

export type AssignmentBookingRow = {
  id: string
  booking_number: string
  service_date: string
  shift: 'morning' | 'noon'
  branch: 'yangon' | 'mandalay'
  status: string
  team_size: number
  total_price: number
  payment_status: string | null
  package_id: string | null
  special_notes: string | null
  urgent_fee: number
  customer: { name: string; phone: string; township: string | null } | null
  service: { name: string; duration_hours: number; tier: string } | null
  assignments: Array<{
    id: string
    worker_id: string
    is_lead: boolean
    assignment_status: string
    worker: { id: string; name: string; phone: string | null; tier: string; township: string | null } | null
  }>
}

// ── Server component ───────────────────────────────────────────────────────────

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: { date?: string; start?: string; end?: string }
}) {
  let todayMyanmar: string
  let tomorrowMyanmar: string
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yangon' })
    const now = new Date()
    todayMyanmar = fmt.format(now)
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    tomorrowMyanmar = fmt.format(tomorrow)
  } catch {
    console.warn('[assignments] Intl tz failed, falling back to UTC')
    todayMyanmar = new Date().toISOString().split('T')[0]
    tomorrowMyanmar = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  }
  const today = todayMyanmar
  const start = searchParams.start ?? searchParams.date ?? todayMyanmar
  const end = searchParams.end ?? searchParams.date ?? tomorrowMyanmar

  const [{ data: bookingsData }, { data: workersData }] = await Promise.all([
    supabaseRead
      .from('bookings')
      .select(`
        id, booking_number, service_date, shift, branch, status, team_size, total_price, payment_status,
        package_id, special_notes, urgent_fee,
        customer:customers(name, phone, township),
        service:services(name, duration_hours, tier),
        assignments:booking_assignments(
          id, worker_id, is_lead, assignment_status,
          worker:workers(id, name, phone, tier, township)
        )
      `)
      .gte('service_date', start)
      .lte('service_date', end)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true }),
    supabaseRead
      .from('workers')
      .select('id, name, tier, township, branch')
      .eq('employment_status', 'active')
      .order('name', { ascending: true }),
  ])

  // Fetch dedicated package workers for any prepaid bookings on this date
  const rawPkgIds = (bookingsData ?? [])
    .filter((b: { package_id?: string | null }) => b.package_id)
    .map((b: { package_id?: string | null }) => b.package_id as string)
  const pkgIds = Array.from(new Set(rawPkgIds))
  const pkgWorkersData: PackageWorkerRow[] =
    pkgIds.length > 0
      ? await supabaseRead
          .from('package_workers')
          .select('package_id, worker_id')
          .in('package_id', pkgIds)
          .then(({ data }) => (data ?? []) as PackageWorkerRow[])
      : []

  return (
    <AssignmentsClient
      start={start}
      end={end}
      today={today}
      bookings={(bookingsData ?? []) as unknown as AssignmentBookingRow[]}
      workers={(workersData ?? []) as ActiveWorker[]}
      packageWorkers={pkgWorkersData}
    />
  )
}
