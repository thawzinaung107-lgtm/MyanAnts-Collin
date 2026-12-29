#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the intended database')
const stops = JSON.parse(await readFile(new URL('../data/osm-bus-stops-seed.json', import.meta.url), 'utf8'))
if (!Array.isArray(stops) || !stops.length) throw new Error('Empty or invalid seed')
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
for (let i = 0; i < stops.length; i += 250) {
  const { error } = await db.from('bus_stops').upsert(stops.slice(i, i + 250), { onConflict: 'osm_id' })
  if (error) throw error
}
console.log(`Upserted ${stops.length} bus stops`)
