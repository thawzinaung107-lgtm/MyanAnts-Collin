import { test, expect } from '@playwright/test'
import { buildOsmDirectionsUrl, formatBusStopQuickReplyLabel } from '../lib/bus-stops'
import { TOWNSHIPS } from '../lib/townships'
import seed from '../data/osm-bus-stops-seed.json'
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
