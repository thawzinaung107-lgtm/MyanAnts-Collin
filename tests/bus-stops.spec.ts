import { test, expect } from '@playwright/test'
import { buildOsmDirectionsUrl, formatBusStopQuickReplyLabel } from '../lib/bus-stops'
import { TOWNSHIPS } from '../lib/townships'
import seed from '../data/osm-bus-stops-seed.json'
import yangon from '../data/yrta-yangon-bus-stops-seed.json'
import { mapTownship, BOUNDS } from '../lib/osm-townships'

test('quick reply labels fit Messenger UTF-16 limit', () => {
  for (const name of ['မြေနီကုန်းဘတ်စ်ကားမှတ်တိုင်', 'A very long English bus stop name', '🚍🚍🚍🚍🚍🚍🚍🚍🚍🚍🚍']) {
    expect(formatBusStopQuickReplyLabel(name).length).toBeLessThanOrEqual(20)
  }
  expect(formatBusStopQuickReplyLabel('Short')).toBe('Short')
})
test('directions use OSM and validate coordinates', () => {
  expect(buildOsmDirectionsUrl(16.8, 96.15)).toEqual({ url: 'https://www.openstreetmap.org/directions?to=16.8,96.15', geo: 'geo:16.8,96.15' })
  for (const coords of [[91, 0], [0, -181], [NaN, 0], [0, Infinity]]) expect(() => buildOsmDirectionsUrl(coords[0], coords[1])).toThrow()
})
test('seed has unique OSM IDs, canonical townships and city coordinates', () => {
  const ids = new Set<number>()
  expect(seed.length).toBeGreaterThan(0)
  for (const stop of seed) {
    const branch = stop.branch as keyof typeof TOWNSHIPS
    expect(TOWNSHIPS[branch]).toContain(stop.township)
    expect(mapTownship(branch, `${stop.township} Township`)).toBe(stop.township)
    expect(Number.isSafeInteger(stop.osm_id)).toBeTruthy()
    expect(ids.has(stop.osm_id)).toBeFalsy(); ids.add(stop.osm_id)
    const [south, west, north, east] = BOUNDS[branch]
    expect(stop.lat).toBeGreaterThanOrEqual(south); expect(stop.lat).toBeLessThanOrEqual(north)
    expect(stop.lng).toBeGreaterThanOrEqual(west); expect(stop.lng).toBeLessThanOrEqual(east)
    expect(stop.name_my.trim()).not.toBe(''); expect(stop.source).toBe('osm')
    expect(typeof stop.is_featured).toBe('boolean'); expect(typeof stop.is_active).toBe('boolean'); expect(Number.isInteger(stop.sort_order)).toBeTruthy()
  }
  expect(mapTownship('mandalay', 'Maha Aung Myay Township')).toBe('Mahaaungmyay')
  expect(mapTownship('yangon', 'unknown')).toBeNull()
})

test('YRTA stops have unique IDs, normalized local names and valid Yangon coordinates', () => {
  const ids = new Set(yangon.map(stop => stop.external_id))
  expect(ids.size).toBe(yangon.length)
  const names = new Set<string>()
  const invalid = yangon.filter(stop => {
    const name = stop.name_my.normalize('NFC').replace(/[\s\u200b-\u200d\ufeff]/g, '')
    names.add(`${stop.township}:${name}`)
    return !name || !/^yrta:\d+$/.test(stop.external_id) || stop.source !== 'yrta' || stop.branch !== 'yangon' ||
      !TOWNSHIPS.yangon.includes(stop.township) || !Number.isInteger(stop.route_count) || stop.route_count < 0 ||
      !(stop.lat >= 16.65 && stop.lat <= 17.15 && stop.lng >= 95.95 && stop.lng <= 96.40)
  })
  expect(invalid).toEqual([])
  expect(names.size).toBe(yangon.length)
})

test('all Yangon townships feature their six busiest stops with distinct Messenger labels', () => {
  expect(TOWNSHIPS.yangon).toHaveLength(26)
  for (const township of TOWNSHIPS.yangon) {
    const stops = yangon.filter(stop => stop.township === township)
    expect.soft(stops.length, `${township}: ${stops.length} stops`).toBeGreaterThanOrEqual(6)
    const featured = stops.filter(stop => stop.is_featured).sort((a, b) => a.sort_order - b.sort_order)
    expect(featured.map(stop => stop.sort_order), township).toEqual([1, 2, 3, 4, 5, 6])
    const counts = stops.map(stop => stop.route_count).sort((a, b) => b - a)
    expect(featured.map(stop => stop.route_count), township).toEqual(counts.slice(0, 6))
    const labels = featured.map(stop => formatBusStopQuickReplyLabel(stop.name_my))
    expect(new Set(labels).size, township).toBe(6)
    for (const label of labels) expect(label.length).toBeLessThanOrEqual(20)
  }
})
