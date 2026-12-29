export function buildOsmDirectionsUrl(lat: number, lng: number): { url: string; geo: string } {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) throw new RangeError('Invalid coordinates')
  return { url: `https://www.openstreetmap.org/directions?to=${lat},${lng}`, geo: `geo:${lat},${lng}` }
}

export function bookingDirections(lat: number | null, lng: number | null) {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  const { url, geo } = buildOsmDirectionsUrl(lat, lng)
  return { url, geo: `${geo}?q=${lat},${lng}` }
}
