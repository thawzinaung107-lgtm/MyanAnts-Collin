export type Branch = 'yangon' | 'mandalay'
export type BusStop = {
  id: string; osm_id: number | null; branch: Branch; township: string
  name_my: string; name_en: string | null; lat: number; lng: number
  is_featured: boolean; is_active: boolean; sort_order: number; source: 'osm' | 'admin'
}

export async function getFeaturedBusStopsByTownship(branch: Branch, township: string, limit = 8): Promise<BusStop[]> {
  const { supabaseRead } = await import('@/lib/supabase')
  const fetchStops = (featured: boolean) => {
    let query = supabaseRead.from('bus_stops').select('*').eq('branch', branch).eq('township', township).eq('is_active', true)
    if (featured) query = query.eq('is_featured', true)
    return query.order('sort_order').order('id').limit(limit)
  }
  const featured = await fetchStops(true)
  if (featured.error) throw new Error(featured.error.message)
  if (featured.data?.length) return featured.data as BusStop[]
  const fallback = await fetchStops(false)
  if (fallback.error) throw new Error(fallback.error.message)
  return (fallback.data ?? []) as BusStop[]
}

export async function searchBusStops(branch: Branch, township: string, query: string, limit = 10): Promise<BusStop[]> {
  const { supabaseRead } = await import('@/lib/supabase')
  // Escape PostgREST filter syntax and LIKE metacharacters; search literal text.
  const term = query.trim().replace(/[\\%_]/g, '\\$&').replace(/[(),.\"]/g, ' ')
  if (!term) return []
  const { data, error } = await supabaseRead.from('bus_stops').select('*').eq('branch', branch).eq('township', township).eq('is_active', true).or(`name_my.ilike.%${term}%,name_en.ilike.%${term}%`).order('sort_order').order('id').limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as BusStop[]
}

export function formatBusStopQuickReplyLabel(name: string): string {
  if (name.length <= 20) return name
  let label = ''
  for (const char of Array.from(name)) { if (label.length + char.length > 19) break; label += char }
  return label + '…'
}

export function buildOsmDirectionsUrl(lat: number, lng: number): { url: string; geo: string } {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) throw new RangeError('Invalid coordinates')
  return { url: `https://www.openstreetmap.org/directions?to=${lat},${lng}`, geo: `geo:${lat},${lng}` }
}
