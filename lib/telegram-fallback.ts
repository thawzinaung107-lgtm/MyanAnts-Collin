/**
 * Deterministic (no-AI) side of the Telegram booking flow.
 *
 * When intent extraction or the AI chat reply is unavailable the bot still has to
 * answer every message and keep collecting booking fields. This module holds the
 * keyword/regex field capture, the inline-button options and the canned replies
 * used on that path. Pure functions only — no database, no network.
 */
import { toAsciiDigits } from '@/lib/phone-utils'
import { TOWNSHIPS } from '@/lib/townships'
import type { TelegramInlineKeyboardButton, TelegramInlineKeyboardMarkup } from '@/lib/telegram'

// ── Inline button options ─────────────────────────────────────────────────────

export const SERVICE_OPTIONS = [
  { value: '3hr standard', label: '3 နာရီ Standard' },
  { value: '3hr vip', label: '3 နာရီ VIP' },
  { value: '8hr standard', label: '8 နာရီ Standard' },
  { value: '8hr vip', label: '8 နာရီ VIP' },
] as const

export const SHIFT_OPTIONS = [
  { value: 'morning', label: 'မနက်ဆိုင်း 9AM-12PM' },
  { value: 'noon', label: 'နေ့ဆိုင်း 2PM-5PM' },
] as const

export const DATE_OPTIONS = [
  { value: 'today', label: 'ဒီနေ့' },
  { value: 'tomorrow', label: 'မနက်ဖြန်' },
  { value: 'day_after', label: 'သဘက်ခါ' },
] as const

export const FIELD_CALLBACK_PREFIX = 'TG_FIELD|'

export type TelegramFieldCallback =
  | { field: 'service_type'; value: string }
  | { field: 'shift'; value: 'morning' | 'noon' }
  | { field: 'date'; value: 'today' | 'tomorrow' | 'day_after' }

/** Whitelist of accepted button payloads — anything else is rejected. */
const FIELD_CALLBACKS = new Map<string, TelegramFieldCallback>()
for (const option of SERVICE_OPTIONS) {
  FIELD_CALLBACKS.set(`${FIELD_CALLBACK_PREFIX}service|${option.value}`, { field: 'service_type', value: option.value })
}
for (const option of SHIFT_OPTIONS) {
  FIELD_CALLBACKS.set(`${FIELD_CALLBACK_PREFIX}shift|${option.value}`, { field: 'shift', value: option.value })
}
for (const option of DATE_OPTIONS) {
  FIELD_CALLBACKS.set(`${FIELD_CALLBACK_PREFIX}date|${option.value}`, { field: 'date', value: option.value })
}

export function parseFieldCallback(data: unknown): TelegramFieldCallback | null {
  if (typeof data !== 'string') return null
  return FIELD_CALLBACKS.get(data) ?? null
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size))
  return rows
}

function optionButtons(
  kind: string,
  options: ReadonlyArray<{ value: string; label: string }>,
): TelegramInlineKeyboardButton[] {
  return options.map((option) => ({
    text: option.label,
    callback_data: `${FIELD_CALLBACK_PREFIX}${kind}|${option.value}`,
  }))
}

/** Service picker: four buttons, two per row. */
export function serviceKeyboard(): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: chunk(optionButtons('service', SERVICE_OPTIONS), 2) }
}

/** Shift picker: morning / noon. */
export function shiftKeyboard(): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: chunk(optionButtons('shift', SHIFT_OPTIONS), 2) }
}

/** Date picker: today / tomorrow / day after tomorrow. */
export function dateKeyboard(): TelegramInlineKeyboardMarkup {
  return { inline_keyboard: chunk(optionButtons('date', DATE_OPTIONS), 3) }
}

/** Buttons for the field being asked, if that field has a fixed set of choices. */
export function keyboardForField(field: string): TelegramInlineKeyboardMarkup | undefined {
  if (field === 'service_type') return serviceKeyboard()
  if (field === 'shift') return shiftKeyboard()
  if (field === 'date') return dateKeyboard()
  return undefined
}

// ── Dates (Yangon time — the bot's customers are in Myanmar) ───────────────────

export function yangonToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: 'year' | 'month' | 'day') => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Turn a date button token into an ISO date; `null` for anything unknown. */
export function resolveDateToken(token: string, today: string = yangonToday()): string | null {
  if (token === 'today') return today
  if (token === 'tomorrow') return addDays(today, 1)
  if (token === 'day_after') return addDays(today, 2)
  return null
}

function nextWeekday(today: string, weekday: number): string {
  const current = new Date(`${today}T00:00:00Z`).getUTCDay()
  return addDays(today, (weekday - current + 7) % 7)
}

const RELATIVE_DATES: Array<{ pattern: RegExp; offset: number }> = [
  { pattern: /ဒီနေ့|ယနေ့|today/i, offset: 0 },
  { pattern: /မနက်ဖြန်|နက်ဖြန်|tomorrow/i, offset: 1 },
  { pattern: /သဘက်ခါ|day after tomorrow/i, offset: 2 },
]

const WEEKDAYS: Array<{ pattern: RegExp; weekday: number }> = [
  { pattern: /တနင်္ဂနွေ|တနင်းဂနွေ|sunday/i, weekday: 0 },
  { pattern: /တနင်္လာ|တနင်းလာ|monday/i, weekday: 1 },
  { pattern: /အင်္ဂါ|အင်းဂါ|tuesday/i, weekday: 2 },
  { pattern: /ဗုဒ္ဓဟူး|wednesday/i, weekday: 3 },
  { pattern: /ကြာသပတေး|thursday/i, weekday: 4 },
  { pattern: /သောကြာ|friday/i, weekday: 5 },
  { pattern: /စနေ|saturday/i, weekday: 6 },
]

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]
const NAMED_DATE = new RegExp('\\b(' + MONTHS.join('|') + ')\\s+(\\d{1,2})(?!\\d)(?:,?\\s+(\\d{4})\\b)?', 'gi')
const SLASH_DATE = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?![\d/])/g

/** Only a day without a month can roll forward. Keep the requested day for strict validation. */
function calendarDate(today: string, day: number, month?: number, year?: number): string {
  const [currentYear, currentMonth, currentDay] = today.split('-').map(Number)
  const roll = month === undefined && day < currentDay
  const targetMonth = month ?? (roll ? currentMonth % 12 + 1 : currentMonth)
  const targetYear = year ?? (roll && currentMonth === 12 ? currentYear + 1 : currentYear)
  return [targetYear, String(targetMonth).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
}

/** Undefined means no date was typed. Null means the date needs clarification. */
export function matchTypedDate(text: string, today: string = yangonToday(), allowSlash = true): string | null | undefined {
  const found: string[] = []
  const normalized = toAsciiDigits(text)
  for (const [iso] of Array.from(normalized.matchAll(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g))) {
    found.push(iso)
  }
  for (const [, day] of Array.from(normalized.matchAll(/(?<![\d/-])(\d{1,2})\s*ရက်/g))) {
    found.push(calendarDate(today, Number(day)))
  }
  if (allowSlash) {
    for (const [, day, month, year] of Array.from(normalized.matchAll(SLASH_DATE))) {
      found.push(calendarDate(today, Number(day), Number(month), year ? Number(year) : undefined))
    }
  }
  for (const [, name, day, year] of Array.from(normalized.matchAll(NAMED_DATE))) {
    found.push(calendarDate(today, Number(day), MONTHS.indexOf(name.toLowerCase()) + 1, year ? Number(year) : undefined))
  }
  if (!found.length) return undefined
  if (found.some(date => !isIsoDate(date) || date < today)) return null
  return new Set(found).size === 1 ? found[0] : null
}

function matchDate(text: string, today: string, allowSlash = true): string | null {
  const typed = matchTypedDate(text, today, allowSlash)
  if (typed === null) return null
  const found: string[] = typed ? [typed] : []

  for (const { pattern, offset } of RELATIVE_DATES) {
    if (pattern.test(text)) found.push(addDays(today, offset))
  }

  for (const { pattern, weekday } of WEEKDAYS) {
    if (pattern.test(text)) found.push(nextWeekday(today, weekday))
  }

  // More than one different date in the same message is ambiguous — ask again.
  if (new Set(found).size !== 1) return null
  return found[0] ?? null
}

// ── Service and shift ─────────────────────────────────────────────────────────

const HOURS_8 = /(?:^|[^\d])8\s*(?:နာရီ|hr|hrs|hour|hours|h(?![a-z]))|ရှစ်နာရီ/i
const HOURS_3 = /(?:^|[^\d])3\s*(?:နာရီ|hr|hrs|hour|hours|h(?![a-z]))|သုံးနာရီ/i
const ALL_DAY = /တစ်နေ့တာ|တနေ့တာ|တစ်နေ့လုံး|all[\s-]?day/i
const VIP = /vip|ဂိုးရဲ့|gold|a-class|a-player/i
const STANDARD = /standard|std|စတန်ဒတ်|စတန်ဒိတ်/i

/**
 * Service hint understood by `findMatchingService`, or `null` when the message
 * is ambiguous. Both hours and tier must be explicit — guessing the tier would
 * mean guessing the price.
 */
export function detectServiceHint(text: string): string | null {
  const is8hr = HOURS_8.test(text) || ALL_DAY.test(text)
  const is3hr = HOURS_3.test(text)
  const isVip = VIP.test(text)
  const isStandard = STANDARD.test(text)
  if (is8hr === is3hr || isVip === isStandard) return null
  return `${is8hr ? '8hr' : '3hr'} ${isVip ? 'vip' : 'standard'}`
}

/** Human label for a stored service value, e.g. "3 နာရီ Standard". */
export function describeService(value: string): string {
  const hint = detectServiceHint(value)
  const option = SERVICE_OPTIONS.find((item) => item.value === hint)
  return option?.label ?? value.trim()
}

function matchShift(text: string): string | null {
  // "မနက်ဖြန်" (tomorrow) must never be read as the morning shift.
  const cleaned = text.replace(/မနက်ဖြန်|နက်ဖြန်|tomorrow/gi, ' ')
  const morning = /မနက်ဆိုင်း|နံနက်ဆိုင်း|မနက်|morning|(?<!\d)9\s*am/i.test(cleaned)
  const noon = /နေ့ဆိုင်း|နေ့လယ်|noon|afternoon|(?<!\d)2\s*pm/i.test(cleaned)
  if (morning === noon) return null
  return morning ? 'morning' : 'noon'
}

// ── Township and location ─────────────────────────────────────────────────────

const TOWNSHIP_BURMESE: Record<string, string> = {
  Hlaing: 'လှိုင်',
  Yankin: 'ရန်ကင်း',
  Tamwe: 'တာမွေ',
  Mayangon: 'မရမ်းကုန်း',
  Sanchaung: 'စမ်းချောင်း',
  Bahan: 'ဗဟန်း',
  Dagon: 'ဒဂုံ',
  Kamayut: 'ကမာရွတ်',
  Insein: 'အင်းစိန်',
  'North Okkalapa': 'မြောက်ဥက္ကလာပ',
  'South Okkalapa': 'တောင်ဥက္ကလာပ',
  Thaketa: 'သာကေတ',
  Mingaladon: 'မင်္ဂလာဒုံ',
  Shwepyitha: 'ရွှေပြည်သာ',
  'Hlaing Tharyar': 'လှိုင်သာယာ',
  'North Dagon': 'မြောက်ဒဂုံ',
  'South Dagon': 'တောင်ဒဂုံ',
  'East Dagon': 'အရှေ့ဒဂုံ',
  Latha: 'လသာ',
  Pabedan: 'ပန်းဘဲတန်',
  Kyauktada: 'ကျောက်တံတား',
  Botahtaung: 'ဗိုလ်တထောင်',
  Pazundaung: 'ပုဇွန်တောင်',
  'Mingala Taungnyunt': 'မင်္ဂလာတောင်ညွန့်',
  Thingangyun: 'သင်္ဃန်းကျွန်း',
  Dawbon: 'ဒေါပုံ',
  Chanmyathazi: 'ချမ်းမြသာစည်',
  Mahaaungmyay: 'မဟာအောင်မြေ',
  Chanayethazan: 'ချမ်းအေးသာစံ',
  Pyigyidagun: 'ပြည်ကြီးတံခွန်',
  Amarapura: 'အမရပူရ',
  Patheingyi: 'ပုသိမ်ကြီး',
}

/** Lower-cased alias (English or Burmese) → canonical township name. */
const TOWNSHIP_ALIASES = new Map<string, string>()
for (const name of Object.values(TOWNSHIPS).flat()) {
  TOWNSHIP_ALIASES.set(name.toLowerCase(), name)
  const burmese = TOWNSHIP_BURMESE[name]
  if (burmese) TOWNSHIP_ALIASES.set(burmese, name)
}

const SEGMENT_SPLIT = /[၊,။\n|]+|(?<!\d)\/|\/(?!\d)/
const BUS_STOP_MARKERS = /မှတ်တိုင်|ဘူတာရုံ|ကားဂိတ်|စျေးတန်း/

function segmentsOf(text: string): string[] {
  return text.split(SEGMENT_SPLIT).map((segment) => segment.trim()).filter(Boolean)
}

function stripTownshipAffix(value: string): string {
  return value.replace(/^မြို့နယ်\s*/, '').replace(/\s*မြို့နယ်$/, '').trim()
}

function stripPostposition(value: string): string {
  const stripped = value.replace(/(?:မှာ|မှ|ကို|က|နဲ့|တွင်|ထဲမှာ|ထဲ)$/, '')
  return stripped.length >= 2 ? stripped : value
}

/** A single short word with no digits — the shape of a township name. */
function isPlausibleTownshipName(candidate: string): boolean {
  return (
    candidate.length >= 2 &&
    candidate.length <= 30 &&
    !/\d/.test(candidate) &&
    !/\s/.test(candidate) &&
    !candidate.includes('မြို့နယ်')
  )
}

/**
 * Township named in the message, as the customer wrote it (without the
 * "မြို့နယ်" affix), or `null`.
 *
 * A known township is recognised anywhere in the message. A name that is not on
 * the coverage list is only accepted when it is written with the "မြို့နယ်"
 * suffix, or when the bot is waiting for the township and the customer replies
 * with a single short word — otherwise the bot asks again instead of guessing.
 */
export function detectTownship(
  messageText: string,
  options: { awaiting?: string; allowUnknown?: boolean } = {},
): string | null {
  if (looksLikeQuestion(messageText)) return null
  const segments = segmentsOf(messageText)

  for (const segment of segments) {
    const candidate = stripTownshipAffix(segment)
    if (!candidate) continue
    if (TOWNSHIP_ALIASES.has(candidate.toLowerCase())) return candidate
    if (segment.endsWith('မြို့နယ်') && isPlausibleTownshipName(candidate)) return candidate
  }

  if (options.awaiting === 'township' && options.allowUnknown && segments.length === 1) {
    const candidate = stripPostposition(stripTownshipAffix(segments[0]))
    if (isPlausibleTownshipName(candidate)) return candidate
  }
  return null
}

/** "ဗဟန်း၊ ရွှေတိဂုံဘုရားမှတ်တိုင်၊ အမှတ်(၁၂) ဗိုလ်ချုပ်လမ်း" → bus stop + address. */
function splitLocation(
  text: string,
  township: string,
  today: string,
  allowSlash: boolean,
): { bus_stop?: string; address?: string } {
  const busStops: string[] = []
  const addresses: string[] = []
  for (const segment of segmentsOf(text)) {
    if (segment.includes(township) || stripTownshipAffix(segment) === township) continue
    // A segment that answers another field is not part of the location.
    if (matchDate(segment, today, allowSlash) || matchShift(segment) || detectServiceHint(segment)) continue
    if (BUS_STOP_MARKERS.test(segment)) busStops.push(segment)
    else addresses.push(segment)
  }
  return {
    bus_stop: busStops.length ? busStops.join('၊ ') : undefined,
    address: addresses.length ? addresses.join('၊ ') : undefined,
  }
}

// ── Keyword field capture ─────────────────────────────────────────────────────

export type KeywordFields = Partial<
  Record<'service_type' | 'date' | 'shift' | 'township' | 'address' | 'bus_stop', string>
>

/**
 * Pull booking fields out of a message with keywords and regex only.
 * Only unambiguous matches are returned; everything else stays empty so the
 * bot can ask again instead of storing a guess.
 *
 * @param awaiting  Key of the field the bot is waiting for (ask order), if any.
 */
export function extractKeywordFields(
  messageText: string,
  options: { today?: string; awaiting?: string } = {},
): KeywordFields {
  const today = options.today ?? yangonToday()
  const text = toAsciiDigits(messageText)
  const fields: KeywordFields = {}
  if (!text.trim()) return fields
  if (looksLikeQuestion(messageText)) {
    // "31 ရက်နေ့ ရလား" answers the date prompt, but no other fields.
    const date = options.awaiting === 'date' ? matchTypedDate(text, today) : undefined
    return date ? { date } : {}
  }

  // Once the booking has advanced, a number like 30/12 can be a house number.
  const allowSlash = !options.awaiting || options.awaiting === 'date' || options.awaiting === 'service_type'
  const date = matchDate(text, today, allowSlash)
  if (date) fields.date = date

  const shift = matchShift(text)
  if (shift) fields.shift = shift

  const service = detectServiceHint(text)
  if (service) fields.service_type = service

  const township = detectTownship(messageText, {
    awaiting: options.awaiting,
    allowUnknown: Object.keys(fields).length === 0,
  })
  if (township) {
    fields.township = township
    Object.assign(fields, splitLocation(text, township, today, allowSlash))
  } else if (
    (options.awaiting === 'address' || options.awaiting === 'bus_stop') &&
    Object.keys(fields).length === 0
  ) {
    // Nothing else recognised and the bot is waiting for a location part —
    // take the message as the answer to that part.
    fields[options.awaiting] = text.trim()
  }

  return fields
}

// ── Message shape ─────────────────────────────────────────────────────────────

const QUESTION_MARK = /[?？]/
const QUESTION_TAIL = /(?:လား|လဲ|ရှင်းပြပေး|ပြောပြပေး|ကူညီပေး)\s*[.!?၊။]*$/
const QUESTION_WORD =
  /ဘယ်|ဘာ|မေးချင်|သိချင်|ရှင်းပြ|ပြောပြပေး|ကူညီ|\b(?:how much|what|when|which|where|why|can i|do you|is there|are there)\b/i

/** A question must not be stored verbatim as a field value. */
export function looksLikeQuestion(messageText: string): boolean {
  const text = toAsciiDigits(messageText).trim()
  return QUESTION_MARK.test(text) || QUESTION_TAIL.test(text) || QUESTION_WORD.test(text)
}

const BOOKING_PATTERN =
  /ခေါ်ချင်|ခေါ်မယ်|ခေါ်လိုက်|ဘိုကင်|booking|အကူ|သန့်ရှင်း|cleaning|ဝန်ဆောင်မှု|ယူမယ်|လိုချင်/i

export function looksLikeBookingRequest(messageText: string): boolean {
  return BOOKING_PATTERN.test(toAsciiDigits(messageText))
}

// ── Canned replies (female voice: ကျွန်မ / ရှင် / နော် / ပါ) ───────────────────

/** Approved price list shown in the welcome message and price questions. */
export const SERVICE_PRICE_LINES = [
  '• 3 နာရီ Standard — 50,000 ကျပ်',
  '• 3 နာရီ VIP — 75,000 ကျပ်',
  '• 8 နာရီ Standard — ရက်သတ္တပတ်အတွင်း 110,000 ကျပ်၊ စနေ/တနင်္ဂနွေ 135,000 ကျပ်',
  '• 8 နာရီ VIP — 160,000 ကျပ်',
]

export const AI_UNAVAILABLE_LINE = 'ကျွန်မ အခု အဖြေအတိအကျ မပေးနိုင်သေးပါဘူးရှင်။'
export const AVAILABILITY_LINE = 'ဝန်ထမ်း ရှိ/မရှိကို အတည်ပြုချိန်မှာ ကျွန်မ စစ်ပေးပါမယ်ရှင်။'

/**
 * Answer a side question without the AI. Availability is only checked when the
 * booking is confirmed, so the reply never promises a slot in advance.
 */
export function deterministicAnswerFor(messageText: string): string {
  const text = toAsciiDigits(messageText).toLowerCase()
  if (/စျေး|ဈေး|ဘယ်လောက်|ကျပ်|price|cost/.test(text)) {
    return ['ဝန်ဆောင်မှု စျေးနှုန်းများ:', ...SERVICE_PRICE_LINES].join('\n')
  }
  if (/ရက်|အချိန်|ဆိုင်း|ရှိလား|ရလား|available/.test(text)) return AVAILABILITY_LINE
  return AI_UNAVAILABLE_LINE
}
