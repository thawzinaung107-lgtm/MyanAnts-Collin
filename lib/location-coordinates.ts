// Shared by the browser GPS guard and the server-side pin and chat validators.
export function validMyanmarCoordinates(lat: unknown, lng: unknown) {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 9.5 && lat <= 28.6 && lng >= 92.0 && lng <= 101.3
}
