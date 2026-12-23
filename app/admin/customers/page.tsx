import { supabaseRead } from '@/lib/supabase'
import CustomersPageClient from './CustomersPageClient'

export const dynamic = 'force-dynamic'

export type CustomerListPackage = {
  id: string
  status: string
  package_name: string
  remaining_sessions: number
  total_sessions: number
  service: { tier: string; duration_hours: number } | null
}

export type CustomerListRow = {
  id: string
  name: string
  phone: string
  township: string | null
  branch: string | null
  address: string | null
  notes: string | null
  created_at: string
  packages: CustomerListPackage[]
}

export default async function CustomersPage() {
  const [{ data: customersData, error }, spentData, lastVisitData] = await Promise.all([
    supabaseRead
      .from('customers')
      .select(`
        id, name, phone, township, branch, address, notes, created_at,
        packages:customer_packages(
          id, status, package_name, remaining_sessions, total_sessions,
          service:services(tier, duration_hours)
        )
      `)
      .order('created_at', { ascending: false }),
    supabaseRead
      .from('bookings')
      .select('customer_id, total_price')
      .eq('status', 'completed')
      .is('package_id', null)
      .then(({ data }) => data ?? []),
    supabaseRead
      .from('bookings')
      .select('customer_id, service_date')
      .eq('status', 'completed')
      .order('service_date', { ascending: false })
      .then(({ data }) => data ?? []),
  ])

  if (error) console.error('Customers fetch error:', error.message)

  // Build lookup maps
  const spentMap = new Map<string, number>()
  for (const b of spentData) {
    if (!b.customer_id) continue
    spentMap.set(b.customer_id, (spentMap.get(b.customer_id) ?? 0) + (b.total_price ?? 0))
  }

  const lastVisitMap = new Map<string, string>()
  for (const b of lastVisitData) {
    if (!b.customer_id) continue
    if (!lastVisitMap.has(b.customer_id)) {
      lastVisitMap.set(b.customer_id, b.service_date)
    }
  }

  // Filter out archived customers (soft-delete via notes prefix)
  const customers = ((customersData ?? []) as unknown as CustomerListRow[]).filter(
    (c) => !c.notes?.startsWith('[ARCHIVED]'),
  )

  return (
    <CustomersPageClient
      customers={customers}
      spentByCustomer={Object.fromEntries(spentMap)}
      lastVisitByCustomer={Object.fromEntries(lastVisitMap)}
    />
  )
}
