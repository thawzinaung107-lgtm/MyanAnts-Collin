import { supabaseRead } from '@/lib/supabase'
import { notFound } from 'next/navigation'
import PackageDetailClient from './PackageDetailClient'

export const dynamic = 'force-dynamic'

// ── Types ─────────────────────────────────────────────────────────────────────

export type PackageDetailBooking = {
  id: string
  booking_number: string
  service_date: string
  shift: string
  status: string
  assignments: Array<{
    is_lead: boolean
    worker: { name: string } | null
  }>
}

export type PackageDetailData = {
  id: string
  package_name: string
  total_sessions: number
  used_sessions: number
  remaining_sessions: number
  total_amount: number
  purchase_date: string
  expiry_date: string
  status: string
  per_visit_price: number | null
  price_paid: number | null
  notes: string | null
  cancel_reason: string | null
  cancel_notes: string | null
  cancelled_at: string | null
  paused_at: string | null
  customer: { id: string; name: string; phone: string } | null
  service: { tier: string; duration_hours: number } | null
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function PackageDetailPage({ params }: { params: { id: string } }) {
  const today = new Date().toISOString().split('T')[0]
  const [pkgResult, bookingsResult, futureCountResult] = await Promise.all([
    supabaseRead
      .from('customer_packages')
      .select(`
        id, package_name, total_sessions, used_sessions, remaining_sessions,
        total_amount, purchase_date, expiry_date, status,
        per_visit_price, price_paid, notes, cancel_reason, cancel_notes, cancelled_at, paused_at,
        customer:customers(id, name, phone),
        service:services(tier, duration_hours)
      `)
      .eq('id', params.id)
      .single(),
    supabaseRead
      .from('bookings')
      .select(`
        id, booking_number, service_date, shift, status,
        assignments:booking_assignments(is_lead, worker:workers(name))
      `)
      .eq('package_id', params.id)
      .order('service_date', { ascending: false }),
    supabaseRead
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('package_id', params.id)
      .not('status', 'in', '("completed","cancelled")')
      .gte('service_date', today),
  ])

  if (pkgResult.error || !pkgResult.data) notFound()
  const { data: customerAddresses } = await supabaseRead
    .from('customer_addresses')
    .select('*')
    .eq('customer_id', (pkgResult.data as unknown as PackageDetailData)?.customer?.id)
    .order('is_default', { ascending: false })

  return (
    <PackageDetailClient
      pkg={pkgResult.data as unknown as PackageDetailData}
      bookings={(bookingsResult.data ?? []) as unknown as PackageDetailBooking[]}
      addresses={customerAddresses || []}
      futureBookingsCount={futureCountResult.count ?? 0}
    />
  )
}
