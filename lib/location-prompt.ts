import { randomUUID } from 'node:crypto'
import { formatBusStopQuickReplyLabel, getFeaturedBusStopsByTownship, type Branch, type BusStop } from '@/lib/bus-stops'
import type { TelegramInlineKeyboardMarkup } from '@/lib/telegram'
import { TOWNSHIPS, TOWNSHIP_ALIASES } from '@/lib/townships'
import { mapTownship } from '@/lib/osm-townships'

type Fields = Record<string, unknown>
export const MAP_PIN_LABEL = '📍 မြေပုံ Pin ချမည်'
export const MANUAL_PROMPT = 'အနီးဆုံးကားမှတ်တိုင် ဒါမှမဟုတ် အနီးအနားက အထင်ကရနေရာလေး ရိုက်ပို့ပေးပါရှင်။'
export const ADDRESS_PROMPT = 'အိမ်အမှတ်နဲ့ လမ်းအမည်ပါဝင်တဲ့ လိပ်စာလေး ပြောပြပေးပါရှင်။'
export const LOCATION_ACK = 'တည်နေရာ မှတ်သားပြီးပါပြီရှင်။'
export const STALE_CHOICE = 'ဒီရွေးချယ်မှုကို သုံးလို့မရတော့ပါဘူးရှင်။ လက်ရှိမေးခွန်းကို ပြန်ဖြေပေးပါနော်။'

// A landmark can be shown to workers before address release. Keep house numbers,
// contact details and multi-part addresses out of that field.
export function privateAddress(text: string) {
  return /(?:အမှတ်|အခန်း|အိမ်နံပါတ်|\b(?:apt|unit|no\.?|house)\s*#?\s*\d|(?:[0-9၀-၉][\s-]*){7}|^\d+\s+.*\b(?:road|street|st|rd|lane)\b)/i.test(text)
}

export function bookingArea(fields: { township?: unknown; branch?: unknown }) {
  const raw = typeof fields.township === 'string' ? fields.township.trim() : ''
  const name = TOWNSHIP_ALIASES.get(raw.replace(/မြို့နယ်$/, '').trim().toLowerCase()) ?? raw
  const township = mapTownship('mandalay', name) ?? mapTownship('yangon', name) ?? name
  const branch: Branch = TOWNSHIPS.mandalay.includes(township) ? 'mandalay'
    : TOWNSHIPS.yangon.includes(township) ? 'yangon' : fields.branch === 'mandalay' ? 'mandalay' : 'yangon'
  return { branch, township }
}

export function mapPinUrl(sessionId: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  const url = new URL('/map/pin', base)
  url.searchParams.set('session', sessionId)
  return url.href
}

export function validMyanmarCoordinates(lat: unknown, lng: unknown) {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 9.5 && lat <= 28.6 && lng >= 92.1 && lng <= 101.3
}

export function clearLocation(fields: Fields) {
  for (const key of ['pin_session_id', 'pin_expires_at', 'awaiting_location_manual', 'awaiting_street_address', 'bus_stop', 'bus_stop_id',
    'bus_stop_name', 'location_source', 'location_lat', 'location_lng', 'addr_confirmed']) delete fields[key]
}

// Keep the existing bus_stop field in sync for address summaries and saved profiles.
export function setLocation(fields: Fields, choice:
  | { source: 'text_only'; name: string }
  | { source: 'bus_stop'; stop: BusStop }
  | { source: 'pin_drop'; lat: number; lng: number; stop?: Pick<BusStop, 'id' | 'name_my'> }) {
  clearLocation(fields)
  fields.location_source = choice.source
  const name = choice.source === 'text_only' ? choice.name.trim() : choice.stop?.name_my
  if (name) fields.bus_stop = fields.bus_stop_name = name
  if (choice.source !== 'text_only') {
    if (choice.stop) fields.bus_stop_id = choice.stop.id
    fields.location_lat = choice.source === 'pin_drop' ? choice.lat : choice.stop.lat
    fields.location_lng = choice.source === 'pin_drop' ? choice.lng : choice.stop.lng
  }
}

export interface LocationFields {
  bus_stop?: unknown; bus_stop_id?: unknown; bus_stop_name?: unknown
  location_source?: unknown; location_lat?: unknown; location_lng?: unknown
}

export function bookingLocation(fields: LocationFields) {
  const { location_source, location_lat, location_lng } = fields
  const busStopName = typeof fields.bus_stop_name === 'string' ? fields.bus_stop_name
    : typeof fields.bus_stop === 'string' ? fields.bus_stop.trim() || undefined : undefined
  if ((location_source === 'bus_stop' || location_source === 'pin_drop') &&
      typeof location_lat === 'number' && typeof location_lng === 'number') {
    return { busStopName, busStopId: typeof fields.bus_stop_id === 'string' ? fields.bus_stop_id : undefined,
      locationSource: location_source, locationLat: location_lat, locationLng: location_lng } as const
  }
  return { busStopName, locationSource: busStopName ? 'text_only' as const : undefined }
}

export async function prepareLocationPrompt(fields: Fields, lookup = getFeaturedBusStopsByTownship) {
  const { branch, township } = bookingArea(fields)
  const stops = await lookup(branch, township, 6).catch(() => {
    console.warn('[location] Stop lookup failed; offering pin and manual entry')
    return []
  })
  const sessionId = randomUUID()
  Object.assign(fields, { branch, pin_session_id: sessionId, pin_expires_at: Date.now() + 30 * 60_000 })
  const text = stops.length ? 'အနီးဆုံးကားမှတ်တိုင်ကို ရွေးပေးပါရှင်။' : MANUAL_PROMPT
  return { stops, sessionId, text: `${text} မြေပုံပေါ်မှာလည်း Pin ချနိုင်ပါတယ်နော်။` }
}

export function telegramLocationKeyboard(stops: BusStop[], sessionId: string): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: [
    ...stops.slice(0, 6).map(stop => [{ text: stop.name_my, callback_data: `BUSSTOP:${stop.id}` }]),
    [{ text: MAP_PIN_LABEL, url: mapPinUrl(sessionId) }],
    [{ text: '✍️ ကိုယ်တိုင်ရိုက်ထည့်မည်', callback_data: 'BUSSTOP:MANUAL' }],
  ] }
}

export function messengerLocationReplies(stops: BusStop[]) {
  const button = (title: string, payload: string) => ({ content_type: 'text' as const, title: formatBusStopQuickReplyLabel(title), payload })
  return [
    ...stops.slice(0, 6).map(stop => button(stop.name_my, `BUSSTOP:${stop.id}`)),
    button(MAP_PIN_LABEL, 'BUSSTOP:PIN'), button('✍️ ကိုယ်တိုင်ရိုက်မည်', 'BUSSTOP:MANUAL'),
  ]
}
