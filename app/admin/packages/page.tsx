export const dynamic = 'force-dynamic'

import { supabaseRead } from '@/lib/supabase'
import { checkExpiredPackages } from '../actions'
import PackagesPageClient from './PackagesPageClient'

// ── Row types ─────────────────────────────────────────────────────────────────

export type PackageWorkerInfo = {
  package_id: string
  worker_id: string
  worker: { name: string; tier: string } | null
}

export type PackageRow = {
  id: string
  package_name: string
  total_sessions: number
  used_sessions: number
  remaining_sessions: number
  total_amount: number
  expiry_date: string
  status: string
  per_visit_price: number | null
  notes: string | null
  cancel_reason: string | null
  cancelled_at: string | null
  paused_at: string | null
  created_at: string
  customer: { id: string; name: string; phone: string } | null
  service: { tier: string; duration_hours: number } | null
}

// ── Server component ───────────────────────────────────────────────────────────

export default async function PackagesPage() {
  await checkExpiredPackages()

  const { data: packagesData } = await supabaseRead
    .from('customer_packages')
    .select(`
      id, package_name, total_sessions, used_sessions, remaining_sessions,
      total_amount, expiry_date, status, per_visit_price, notes, created_at, cancel_reason, cancelled_at, paused_at,
      customer:customers(id, name, phone),
      service:services(tier, duration_hours)
    `)
    .order('created_at', { ascending: false })

  const packages = (packagesData ?? []) as unknown as PackageRow[]

  const workersData = await supabaseRead
      .from('package_workers')
      .select('package_id, worker_id, worker:workers(name, tier)')
      .then(({ data }) => (data ?? []) as unknown as PackageWorkerInfo[])

  return (
    <PackagesPageClient
      packages={packages}
      pkgWorkers={workersData}
    />
  )
}
