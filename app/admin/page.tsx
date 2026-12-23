// Force this page to always server-render on demand.
// Prevents Next.js from attempting static pre-render at build time,
// which would fail because supabaseRead uses cache: 'no-store'.
export const dynamic = 'force-dynamic'

import { supabaseRead } from '@/lib/supabase'
import { withRetry } from '@/lib/supabase-retry'
import DashboardClient from './components/DashboardClient'
import type {
  Booking,
  Customer,
  Service,
  BookingAssignment,
  Worker,
} from '@/types/database'

// ── Joined row types exported so child components can use them ────────────────

export type WorkerBasic = Pick<Worker, 'id' | 'name' | 'tier' | 'township'>

export type AssignmentRow = Omit<BookingAssignment, 'booking_id'> & {
  worker: WorkerBasic | null
}

export type PackageBasic = {
  id: string
  package_name: string
  remaining_sessions: number
  total_sessions: number
  status: string
}

export type BookingRow = Booking & {
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'township' | 'address' | 'notes'> | null
  service: Pick<Service, 'id' | 'name' | 'duration_hours' | 'tier'> | null
  assignments: AssignmentRow[]
  package: PackageBasic | null
}

export interface DashboardStats {
  totalToday: number
  pendingAssignment: number
  assigned: number
  inProgress: number
  completedToday: number
  todayRevenue: number
}

export interface DashboardAlerts {
  lowRatings: number
  openComplaints: number
  noShows: number
  firstComplaintWorkerId: string | null
}

// ── Server component — all Supabase fetching happens here ─────────────────────

export default async function AdminPage({
  searchParams,
}: {
  searchParams: { date?: string; start?: string; end?: string; customer_id?: string; package_id?: string }
}) {
  const today = new Date().toISOString().split('T')[0]
  const start = searchParams.start ?? searchParams.date ?? today
  const end = searchParams.end ?? searchParams.date ?? today

  // Fetch range: at minimum 7 days back (for recent bookings table), extended if range is wider
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  const fetchStart = start < sevenDaysAgo ? start : sevenDaysAgo
  const fetchEnd = end > today ? end : today

  const rows = await withRetry(async () => {
    const { data, error } = await supabaseRead
      .from('bookings')
      .select(
        `
        *,
        customer:customers(id, name, phone, township, address, notes),
        service:services(id, name, duration_hours, tier),
        assignments:booking_assignments(
          id, worker_id, is_lead, assignment_status,
          offered_at, responded_at, details_sent_at, created_at,
          worker:workers(id, name, tier, township)
        ),
        package:customer_packages(
          id, package_name, remaining_sessions, total_sessions, status
        )
      `
      )
      .gte('service_date', fetchStart)
      .lte('service_date', fetchEnd)
      .order('service_date', { ascending: true })
      .order('created_at', { ascending: false })
    if (error) {
      // Throwing here lets withRetry retry, then error.tsx catch it.
      throw new Error(`Failed to fetch bookings: ${error.message}`)
    }
    return (data ?? []) as BookingRow[]
  })
  console.log('[AdminPage] fetched:', rows.length, 'bookings')

  const rangeRows = rows.filter((b) => b.service_date >= start && b.service_date <= end)

  const stats: DashboardStats = {
    totalToday: rangeRows.length,
    pendingAssignment: rangeRows.filter((b) => b.status === 'pending_assignment').length,
    assigned: rangeRows.filter((b) => b.status === 'assigned').length,
    inProgress: rangeRows.filter((b) => b.status === 'in_progress').length,
    completedToday: rangeRows.filter((b) => b.status === 'completed').length,
    todayRevenue: rangeRows
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.total_price ?? 0), 0),
  }

  const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [{ count: lowRatingsCount }, { count: openComplaintsCount }, { count: noShowsCount }, firstComplaint] = await Promise.all([
    supabaseRead
      .from('worker_feedback')
      .select('*', { count: 'exact', head: true })
      .lte('rating', 2)
      .gt('created_at', sevenDaysAgoIso),
    supabaseRead
      .from('worker_complaints')
      .select('*', { count: 'exact', head: true })
      .in('status', ['open', 'investigating']),
    supabaseRead
      .from('worker_shifts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'no_show')
      .gt('created_at', sevenDaysAgoIso),
    supabaseRead
      .from('worker_complaints')
      .select('worker_id')
      .in('status', ['open', 'investigating'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const alerts: DashboardAlerts = {
    lowRatings: lowRatingsCount ?? 0,
    openComplaints: openComplaintsCount ?? 0,
    noShows: noShowsCount ?? 0,
    firstComplaintWorkerId: firstComplaint?.data?.worker_id ?? null,
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <DashboardClient
        bookings={rows}
        stats={stats}
        alerts={alerts}
        start={start}
        end={end}
        today={today}
        initialCustomerId={searchParams.customer_id}
        initialPackageId={searchParams.package_id}
      />
    </div>
  )
}
