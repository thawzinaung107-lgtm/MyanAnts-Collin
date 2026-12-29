#!/usr/bin/env node
// OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright
// Node 22.6+ supports stripping the township module's TypeScript annotations.
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { BOUNDS, mapTownship } from '../lib/osm-townships.ts'

export async function importStops() {
  const stops = new Map()
  for (const [branch, box] of Object.entries(BOUNDS)) {
    // Associate each stop with an actual administrative boundary, never infer from a name or rough box.
    const query = `[out:json][timeout:180];relation[boundary=administrative][admin_level=7](${box.join(',')})->.r;map_to_area.r->.areas;foreach.areas->.a(.a out tags; (nwr[highway=bus_stop](area.a);nwr[public_transport=platform][bus=yes](area.a););out center;);`
    const response = await fetch(process.env.OVERPASS_URL || 'https://overpass.private.coffee/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(210000) })
    if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`)
    const body = await response.json()
    if (body.remark) throw new Error(`Overpass incomplete: ${body.remark}`)
    let township = null
    for (const el of body.elements) {
      if (el.type === 'area') { township = mapTownship(branch, el.tags?.['name:en'] || el.tags?.name); continue }
      const name = el.tags?.['name:my'] || el.tags?.name || el.tags?.['name:en']
      const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon
      if (!township || !name || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < box[0] || lat > box[2] || lng < box[1] || lng > box[3]) continue
      if (!stops.has(el.id)) stops.set(el.id, { osm_id: el.id, branch, township, name_my: name, name_en: el.tags?.['name:en'] || null, lat, lng, is_featured: false, is_active: true, sort_order: 0, source: 'osm' })
    }
  }
  if (!stops.size) throw new Error('No mapped stops found; refusing to overwrite the seed')
  const output = [...stops.values()].sort((a, b) => a.branch.localeCompare(b.branch) || a.township.localeCompare(b.township) || a.osm_id - b.osm_id)
  await writeFile(new URL('../data/osm-bus-stops-seed.json', import.meta.url), JSON.stringify(output, null, 2) + '\n')
  console.log(`Wrote ${output.length} stops. Review featured selections before seeding.`)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) importStops().catch(e => { console.error(e); process.exitCode = 1 })
