#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the intended database')
async function loadSeed(file) {
  const rows = JSON.parse(await readFile(new URL(`../data/${file}`, import.meta.url), 'utf8'))
  if (!Array.isArray(rows) || !rows.length) throw new Error(`Empty or invalid seed: ${file}`)
  return rows
}
const [yangon, osm] = await Promise.all([loadSeed('yrta-yangon-bus-stops-seed.json'), loadSeed('osm-bus-stops-seed.json')])
const mandalay = osm.filter(stop => stop.branch === 'mandalay' && stop.source === 'osm')
  .map(stop => ({ ...stop, external_id: `osm:${stop.osm_id}`, route_count: 0 }))
if (!mandalay.length || mandalay.some(stop => !Number.isSafeInteger(stop.osm_id)) ||
    yangon.some(stop => stop.branch !== 'yangon' || stop.source !== 'yrta' || !/^yrta:\d+$/.test(stop.external_id))) {
  throw new Error('Invalid bus stop sources or IDs')
}
const stops = [...yangon, ...mandalay]
if (new Set(stops.map(stop => stop.external_id)).size !== stops.length) throw new Error('Duplicate external IDs')
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
// Keep each source's columns separate: OSM has osm_id/is_active, YRTA uses database defaults.
for (const batch of [yangon, mandalay]) {
  for (let i = 0; i < batch.length; i += 250) {
    const { error } = await db.from('bus_stops').upsert(batch.slice(i, i + 250), { onConflict: 'external_id' })
    if (error) throw error
  }
}
console.log(`Upserted ${stops.length} bus stops`)
