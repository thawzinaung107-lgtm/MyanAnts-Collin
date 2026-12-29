#!/usr/bin/env node
// Yangon Region Transport Authority / YBS, via aungphone-mm/yangon-bus and thantthet/YBS-Data.
import { readFile, writeFile } from 'node:fs/promises'
import { TOWNSHIPS } from '../lib/townships.ts'

const lookup = 'https://raw.githubusercontent.com/aungphone-mm/yangon-bus/main/public/data/stop_lookup.json'
const fallback = 'https://raw.githubusercontent.com/thantthet/YBS-Data/master/data/stops.tsv'
const seedFile = new URL('../data/yrta-yangon-bus-stops-seed.json', import.meta.url)
const normalize = value => value.normalize('NFC').replace(/[\s\u200b-\u200d\ufeff]/gu, '').toLowerCase()
const townships = new Map(TOWNSHIPS.yangon.map(name => [normalize(name), name]))
const aliases = {
  Mayangone: 'Mayangon', Hlaingthaya: 'Hlaing Tharyar', Hlaingtharya: 'Hlaing Tharyar',
  MingalarTaungnyunt: 'Mingala Taungnyunt', Mingalardon: 'Mingaladon',
  ShwePyithar: 'Shwepyitha',
  // Stop 2508 puts its street in township_en; township_mm in stops.tsv identifies Mayangone.
  MinDhammaRoad: 'Mayangon',
}
for (const [alias, name] of Object.entries(aliases)) townships.set(normalize(alias), name)

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}

async function loadStops() {
  try {
    const { stops } = JSON.parse(await download(lookup))
    if (!stops || !Object.keys(stops).length) throw new Error('Empty stop lookup')
    return Object.values(stops)
  } catch (error) {
    console.warn(`Using YBS TSV with last known route counts: ${error.message}`)
    // The TSV shares lookup IDs but has no routes. Reuse known counts only for matching stops.
    const previous = await readFile(seedFile, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
      return '[]'
    })
    const counts = new Map(JSON.parse(previous).map(stop => [stop.external_id, stop.route_count]))
    const [header, ...lines] = (await download(fallback)).trimEnd().split(/\r?\n/)
    const columns = header.split('\t')
    return lines.map(line => {
      const fields = line.split('\t')
      const row = Object.fromEntries(columns.map((column, i) => [column, fields[i]]))
      return { ...row, route_count: counts.get(`yrta:${row.id}`) ?? 0 }
    })
  }
}

// Representative hubs from the lookup, used when route counts are unavailable.
const hubs = new Set([885, 887, 889, 628, 1238, 374, 1121, 144, 269, 319, 367, 1031,
  1468, 39, 141, 447, 525, 1247, 194, 222, 471, 1219, 129, 372, 1510, 162, 6, 969])

function buildSeed(rows) {
  const groups = new Map(TOWNSHIPS.yangon.map(name => [name, new Map()]))
  const ids = new Set()
  for (const row of rows) {
    const township = townships.get(normalize(row.township_en ?? ''))
    const name_my = row.name_mm?.normalize('NFC').trim().replace(/\s+/gu, ' ')
    const lat = Number(row.lat), lng = Number(row.lng), id = Number(row.id)
    if (!township || !name_my || !normalize(name_my) || !(lat >= 16.65 && lat <= 17.15 && lng >= 95.95 && lng <= 96.40)) continue
    if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) throw new Error(`Invalid or duplicate stop ID: ${row.id}`)
    ids.add(id)
    const route_count = row.route_count ?? row.routes?.length ?? 0
    if (!Number.isInteger(route_count) || route_count < 0) throw new Error(`Invalid route count: ${id}`)
    const stops = groups.get(township)
    const key = normalize(name_my)
    const previous = stops.get(key)
    if (!previous || route_count > previous.route_count || (route_count === previous.route_count && id < previous.id)) {
      stops.set(key, { id, township, name_my, name_en: row.name_en?.trim() || null, lat, lng, route_count })
    }
  }

  const output = []
  for (const [township, stops] of groups) {
    if (!stops.size) throw new Error(`Missing coverage for ${township}; refusing to replace seed`)
    if (stops.size < 6) console.warn(`${township}: only ${stops.size} stops`)
    const ranked = [...stops.values()].sort((a, b) => {
      if (a.route_count !== b.route_count) return b.route_count - a.route_count
      if (!a.route_count && hubs.has(a.id) !== hubs.has(b.id)) return hubs.has(a.id) ? -1 : 1
      return a.id - b.id
    })
    ranked.forEach(({ id, ...stop }, index) => {
      output.push({ external_id: `yrta:${id}`, source: 'yrta', branch: 'yangon', ...stop,
        is_featured: index < 6, sort_order: index + 1 })
    })
    console.log(`${township}: ${stops.size}`)
  }
  return output
}

const output = buildSeed(await loadStops())
await writeFile(seedFile, JSON.stringify(output, null, 2) + '\n')
console.log(`Wrote ${output.length} YRTA stops, ${output.filter(stop => stop.is_featured).length} featured`)
