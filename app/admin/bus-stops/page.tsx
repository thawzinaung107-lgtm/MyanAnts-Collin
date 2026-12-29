import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseRead } from '@/lib/supabase'
import type { BusStop } from '@/lib/bus-stops'
import BusStopsManager from './BusStopsManager'

export const dynamic = 'force-dynamic'
export default async function BusStopsPage() {
  await requireAdmin()
  const stops: BusStop[] = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseRead.from('bus_stops').select('*').order('sort_order').order('id').range(offset, offset + pageSize - 1)
    if (error) throw new Error(`Failed to load bus stops: ${error.message}`)
    stops.push(...(data ?? []) as BusStop[])
    if ((data?.length ?? 0) < pageSize) break
  }
  return <BusStopsManager stops={stops} />
}
