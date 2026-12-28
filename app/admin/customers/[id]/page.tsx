import { supabaseRead } from '@/lib/supabase'
import { notFound } from 'next/navigation'
import CustomerDetailClient from './CustomerDetailClient'
import { checkExpiredPackages } from '../../actions'
// CustomerAddress is not yet in database.ts — define inline here
export type CustomerAddress = {
  id: string
  customer_id: string
  label: string
  address: string
  township: string | null
  is_default: boolean
  contact_name: string | null
  contact_phone: string | null
  created_at: string
}

export const dynamic = 'force-dynamic'

// ── Types ─────────────────────────────────────────────────────────────────────

export type CustomerDetailData = {
  id: string
  name: string
  phone: string
  address: string | null
  township: string | null
  branch: string | null
  notes: string | null
  messenger_psid: string | null
  marketing_opt_out: boolean
  created_at: string
}

export type PackageWorkerInfo = {
  rotation_order: number
  workers: { id: string; name: string } | null
}

export type PackageDetailRow = {
  id: string
  package_name: string
  total_sessions: number
  used_sessions: number
  remaining_sessions: number
  total_amount: number
  validity_months: number
  purchase_date: string
  expiry_date: string
  status: string
  per_visit_price: number | null
  notes: string | null
  created_at: string
  package_workers: PackageWorkerInfo[]
}

export type BookingHistoryRow = {
  id: string
  booking_number: string
  service_date: string
  shift: string
  status: string
  total_price: number
  package_id: string | null
  service: { name: string; duration_hours: number; tier: string } | null
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function CustomerDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const { id } = params

  // Auto-expire packages past their expiry_date before fetching
  await checkExpiredPackages()

  const [customerRes, packagesRes, addressesRes, bookingsRes] = await Promise.all([
    supabaseRead
      .from('customers')
      .select('id, name, phone, address, township, branch, notes, messenger_psid, marketing_opt_out, created_at')
      .eq('id', id)
      .single(),

    supabaseRead
      .from('customer_packages')
      .select(`
        id, package_name, total_sessions, used_sessions, remaining_sessions,
        total_amount, validity_months, purchase_date, expiry_date, status,
        per_visit_price, notes, created_at,
        package_workers(rotation_order, workers(id, name))
      `)
      .eq('customer_id', id)
      .order('created_at', { ascending: false }),

    supabaseRead
      .from('customer_addresses')
      .select('*')
      .eq('customer_id', id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false }),

    supabaseRead
      .from('bookings')
      .select(`
        id, booking_number, service_date, shift, status,
        total_price, package_id,
        service:services(name, duration_hours, tier)
      `)
      .eq('customer_id', id)
      .order('service_date', { ascending: false })
      .limit(50),
  ])

  let customer = customerRes.data
  if (customerRes.error && (customerRes.error.code === '42703' || customerRes.error.code === 'PGRST204') && customerRes.error.message.includes('marketing_opt_out')) {
    const fallback = await supabaseRead.from('customers').select('id, name, phone, address, township, branch, notes, messenger_psid, created_at').eq('id', id).single()
    if (fallback.error && fallback.error.code !== 'PGRST116') throw new Error(fallback.error.message)
    customer = fallback.data ? { ...fallback.data, marketing_opt_out: false } : null
  } else if (customerRes.error && customerRes.error.code !== 'PGRST116') {
    throw new Error(customerRes.error.message)
  }
  if (!customer) notFound()

  return (
    <CustomerDetailClient
      customer={customer as CustomerDetailData}
      packages={(packagesRes.data ?? []) as unknown as PackageDetailRow[]}
      addresses={(addressesRes.data ?? []) as unknown as CustomerAddress[]}
      bookings={(bookingsRes.data ?? []) as unknown as BookingHistoryRow[]}
    />
  )
}
