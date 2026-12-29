export type Branch = 'yangon' | 'mandalay'
export type BusStop = {
  id: string; osm_id: number | null; branch: Branch; township: string
  name_my: string; name_en: string | null; lat: number; lng: number
  is_featured: boolean; is_active: boolean; sort_order: number; source: 'osm' | 'yrta' | 'admin'
  external_id?: string | null; route_count?: number
}

export async function getFeaturedBusStopsByTownship(branch: Branch, township: string, limit = 8): Promise<BusStop[]> {
  const { supabaseRead } = await import('@/lib/supabase')
  const fetchStops = (featured: boolean, curated = false) => {
    let query = supabaseRead.from('bus_stops').select('*').eq('branch', branch).eq('township', township).eq('is_active', true)
    if (featured) query = query.eq('is_featured', true)
    // Legacy Yangon OSM features start at order 0 and would displace the sixth hub.
    if (curated) query = query.in('source', ['yrta', 'admin'])
    return query.order('sort_order').order('id').limit(limit)
  }
  let featured = await fetchStops(true, branch === 'yangon')
  if (featured.error) throw new Error(featured.error.message)
  if (branch === 'yangon' && !featured.data?.length) {
    featured = await fetchStops(true)
    if (featured.error) throw new Error(featured.error.message)
  }
  if (featured.data?.length) return featured.data as BusStop[]
  const fallback = await fetchStops(false)
  if (fallback.error) throw new Error(fallback.error.message)
  return (fallback.data ?? []) as BusStop[]
}

export type SearchStop = Pick<BusStop, 'id' | 'name_my' | 'name_en' | 'township' | 'lat' | 'lng' | 'source'>

export async function searchBusStops(branch: Branch, township: string, query: string): Promise<SearchStop[]> {
  const { supabaseRead } = await import('@/lib/supabase')
  // Quote PostgREST values so punctuation in stop names cannot add predicates.
  const term = query.replace(/\*/g, ' ').trim().replace(/[\\%_]/g, '\\$&').replace(/[\\"]/g, '\\$&')
  if (!term) return []
  const results: SearchStop[] = []
  // Limit each group in SQL, so a busy hub elsewhere cannot crowd out a local match.
  for (const local of township ? [true, false] : [false]) {
    let stops = supabaseRead.from('bus_stops').select('id,name_my,name_en,township,lat,lng,source')
      .eq('branch', branch).eq('is_active', true).or(`name_my.ilike."%${term}%",name_en.ilike."%${term}%"`)
    if (township) stops = local ? stops.eq('township', township) : stops.neq('township', township)
    const { data, error } = await stops.order('route_count', { ascending: false }).order('id').limit(8 - results.length)
    if (error) throw new Error(error.message)
    results.push(...(data ?? []) as SearchStop[])
    if (results.length === 8) break
  }
  return results
}

export async function getBusStopById(id: string, branch: Branch, township: string): Promise<BusStop | null> {
  const { supabaseAdmin } = await import('@/lib/supabase')
  const { data, error } = await supabaseAdmin.from('bus_stops').select('*').eq('id', id).eq('branch', branch).eq('township', township).eq('is_active', true).maybeSingle()
  if (error) throw new Error(error.message)
  return data as BusStop | null
}

type Hint = Pick<BusStop, 'id' | 'name_my' | 'name_en' | 'township' | 'lat' | 'lng'>

export async function nearestBusStop(branch: Branch, lat: number, lng: number) {
  const { supabaseRead } = await import('@/lib/supabase')
  let nearest: (Hint & { distance_m: number }) | null = null
  const rad = Math.PI / 180
  // A branch can exceed the PostgREST row limit. Keep only the closest match.
  for (let offset = 0; ; offset += 500) {
    const query = supabaseRead.from('bus_stops').select('id,name_my,name_en,township,lat,lng')
      .eq('branch', branch).eq('is_active', true).order('id').range(offset, offset + 499)
    const { data, error } = branch === 'yangon' ? await query.in('source', ['yrta', 'osm']) : await query.eq('source', 'osm')
    if (error) throw new Error('Could not load stops')
    for (const stop of data ?? []) {
      const a = Math.sin((stop?.lat - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(stop?.lat * rad)
        * Math.sin((stop?.lng - lng) * rad / 2) ** 2
      const distance_m = 12742000 * Math.asin(Math.sqrt(a))
      if (!nearest || distance_m < nearest.distance_m) nearest = { ...stop, distance_m }
    }
    if ((data?.length ?? 0) < 500) break
  }
  return nearest && { ...nearest, distance_m: Math.round(nearest.distance_m) }
}

export function formatBusStopQuickReplyLabel(name: string): string {
  if (name.length <= 20) return name
  let label = ''
  for (const char of Array.from(name)) { if (label.length + char.length > 19) break; label += char }
  return label + '…'
}

export { buildOsmDirectionsUrl } from '@/lib/osm-directions'
