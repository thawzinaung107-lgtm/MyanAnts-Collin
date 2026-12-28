export type FollowupType = 'post_service' | 'dormant'
export type FollowupChannel = 'telegram' | 'messenger' | 'ops_task'
export type FollowupStatus = 'sent' | 'queued_ops' | 'skipped' | 'failed'

// updated_at is database-managed metadata, rather than a scheduling setting.
export type FollowupSettings = {
  id: 'default'
  post_service_enabled: boolean
  post_service_delay_hours: number
  post_service_template: string
  dormant_enabled: boolean
  dormant_inactivity_days: number
  dormant_frequency_days: number
  dormant_max_attempts: number
  dormant_daily_cap: number
  dormant_template: string
  quiet_hours_start: number
  quiet_hours_end: number
}

export type PostServiceCandidate = {
  serviceDate: string
  shift: string
  durationHours?: number | null
  status: string
  alreadySent: boolean
  marketingOptOut: boolean
}

export type DormantCandidate = {
  lastServiceDate: string | null
  marketingOptOut: boolean
  hasActiveBooking: boolean
  logs: { followupType: FollowupType; status: FollowupStatus; sentAt: string }[]
}

export type FollowupDecision = { due: boolean; reason: string; dueAt?: Date }

export const DEFAULT_FOLLOWUP_SETTINGS: FollowupSettings = {
  id: 'default',
  post_service_enabled: true,
  post_service_delay_hours: 2,
  post_service_template: 'မင်္ဂလာပါ {{customer_name}} ရှင် 🌸 မြန်အံ့ {{service_type}} ကို {{service_date}} က အသုံးပြုတဲ့အတွက် ကျေးဇူးတင်ပါတယ်ရှင်။ ဝန်ဆောင်မှု အဆင်ပြေရဲ့လားရှင်? အကြံပြုချက်လေးရှိရင် ပြောပြပေးလို့ရပါတယ်နော်။ {{review_url}}',
  dormant_enabled: true,
  dormant_inactivity_days: 30,
  dormant_frequency_days: 30,
  dormant_max_attempts: 3,
  dormant_daily_cap: 30,
  dormant_template: 'မင်္ဂလာပါ {{customer_name}} ရှင် 🌸 မြန်အံ့ {{last_service_type}} ကို {{last_service_date}} က အသုံးပြုခဲ့တာ {{days_since_last}} ရက်လောက်ရှိပြီမို့ သတိတရ နှုတ်ဆက်လိုက်တာပါရှင်။ အိမ်သန့်ရှင်းရေး ထပ်လိုအပ်ရင် အချိန်မရွေး booking တင်လို့ရပါတယ်နော်။',
  quiet_hours_start: 21,
  quiet_hours_end: 8,
}

export const DORMANT_FREQUENCY_PRESETS = [7, 14, 30, 60, 90] as const
export const POST_SERVICE_TEMPLATE_VARS = ['customer_name', 'service_type', 'service_name', 'service_date', 'booking_number', 'shift', 'review_url'] as const
export const DORMANT_TEMPLATE_VARS = ['customer_name', 'last_service_type', 'last_service_name', 'last_service_date', 'days_since_last'] as const

const DAY_MS = 24 * 60 * 60 * 1000
const YANGON_OFFSET_MS = (6 * 60 + 30) * 60 * 1000

// Parse only a real ISO calendar date; Date.parse otherwise normalizes invalid days.
function calendarDateMs(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed : null
}

export function formatFollowupDate(isoDate?: string | null): string {
  const date = calendarDateMs(isoDate ?? null)
  return date === null ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date))
}

export function formatFollowupShiftMm(shift?: string | null): string {
  return shift === 'morning' ? 'မနက်ပိုင်း' : shift === 'afternoon' || shift === 'noon' ? 'နေ့လယ်ပိုင်း' : shift === 'full_day' ? 'တစ်နေ့လုံး' : ''
}

function yangonCalendarDay(time: number): number {
  return Math.floor((time + YANGON_OFFSET_MS) / DAY_MS)
}

export function computeServiceEndTimeUtc(serviceDate: string, shift: string, durationHours?: number | null): Date | null {
  const date = calendarDateMs(serviceDate)
  const start = shift === 'morning' || shift === 'full_day' ? 9 : shift === 'afternoon' ? 14 : null
  const duration = durationHours ?? (shift === 'full_day' ? 8 : 3)
  if (date === null || start === null || !Number.isFinite(duration) || duration < 0) return null
  const end = new Date(date - YANGON_OFFSET_MS + (start + duration) * 60 * 60 * 1000)
  return Number.isFinite(end.getTime()) ? end : null
}

export function isWithinQuietHours(now: Date, quietStartHour: number, quietEndHour: number): boolean {
  if (quietStartHour === quietEndHour) return false
  const hour = new Date(now.getTime() + YANGON_OFFSET_MS).getUTCHours()
  return quietStartHour > quietEndHour
    ? hour >= quietStartHour || hour < quietEndHour
    : hour >= quietStartHour && hour < quietEndHour
}

export function evaluatePostServiceFollowup(candidate: PostServiceCandidate, settings: FollowupSettings, now: Date): FollowupDecision {
  if (!settings.post_service_enabled) return { due: false, reason: 'disabled' }
  if (!['confirmed', 'assigned', 'in_progress', 'completed'].includes(candidate.status)) return { due: false, reason: 'ineligible_status' }
  if (candidate.alreadySent) return { due: false, reason: 'already_sent' }
  if (candidate.marketingOptOut) return { due: false, reason: 'opted_out' }
  const end = computeServiceEndTimeUtc(candidate.serviceDate, candidate.shift, candidate.durationHours)
  if (!end || !Number.isFinite(now.getTime())) return { due: false, reason: 'invalid_date' }
  const dueAt = new Date(end.getTime() + settings.post_service_delay_hours * 60 * 60 * 1000)
  if (now.getTime() < dueAt.getTime()) return { due: false, reason: 'not_due', dueAt }
  if (isWithinQuietHours(now, settings.quiet_hours_start, settings.quiet_hours_end)) return { due: false, reason: 'quiet_hours', dueAt }
  return { due: true, reason: 'due', dueAt }
}

export function evaluateDormantCustomer(candidate: DormantCandidate, settings: FollowupSettings, now: Date): { due: boolean; reason: string; daysSinceLast: number; nextAttemptNumber: number } {
  const serviceDay = calendarDateMs(candidate.lastServiceDate)
  const nowMs = now.getTime()
  const validDate = serviceDay !== null && Number.isFinite(nowMs)
  const daysSinceLast = validDate ? yangonCalendarDay(nowMs) - serviceDay / DAY_MS : 0
  // Service dates are calendar dates; compare log instants to Yangon midnight.
  const logs = validDate ? candidate.logs
    .filter(log => log.followupType === 'dormant' && (log.status === 'sent' || log.status === 'queued_ops'))
    .map(log => Date.parse(log.sentAt))
    .filter(time => Number.isFinite(time) && time > serviceDay - YANGON_OFFSET_MS && time <= nowMs) : []
  const nextAttemptNumber = logs.length + 1
  const decision = (due: boolean, reason: string) => ({ due, reason, daysSinceLast, nextAttemptNumber })
  if (!settings.dormant_enabled) return decision(false, 'disabled')
  if (candidate.marketingOptOut) return decision(false, 'opted_out')
  if (candidate.hasActiveBooking) return decision(false, 'active_booking')
  if (!validDate) return decision(false, 'invalid_date')
  if (daysSinceLast < settings.dormant_inactivity_days) return decision(false, 'not_inactive_long_enough')
  if (logs.length >= settings.dormant_max_attempts) return decision(false, 'max_attempts')
  if (logs.length && yangonCalendarDay(nowMs) - yangonCalendarDay(Math.max(...logs)) < settings.dormant_frequency_days) return decision(false, 'frequency_cooldown')
  if (isWithinQuietHours(now, settings.quiet_hours_start, settings.quiet_hours_end)) return decision(false, 'quiet_hours')
  return decision(true, 'due')
}

export function renderFollowupTemplate(template: string, vars: Record<string, string | number | null | undefined>): string {
  return template.replace(/{{\s*([\w]+)\s*}}/g, (_, key: string) => String(vars[key] ?? ''))
    .replace(/[^\S\r\n]{2,}/g, ' ')
    .replace(/^[^\S\r\n]+|[^\S\r\n]+$/gm, '')
    .trim()
}

export function validateFollowupSettings(input: Partial<FollowupSettings>): { valid: boolean; errors: string[]; normalized?: FollowupSettings } {
  const normalized = { ...DEFAULT_FOLLOWUP_SETTINGS, ...input }
  const errors: string[] = []
  if (normalized.id !== 'default') errors.push('id must be default')
  for (const key of ['post_service_enabled', 'dormant_enabled'] as const) {
    if (typeof normalized[key] !== 'boolean') errors.push(`${key} must be a boolean`)
  }
  const bounds = [
    ['post_service_delay_hours', 0, 168, false],
    ['dormant_inactivity_days', 1, 365, true],
    ['dormant_frequency_days', 1, 365, true],
    ['dormant_max_attempts', 1, 20, true],
    ['dormant_daily_cap', 1, 500, true],
    ['quiet_hours_start', 0, 23, true],
    ['quiet_hours_end', 0, 23, true],
  ] as const
  for (const [key, min, max, integer] of bounds) {
    const value = normalized[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) errors.push(`${key} must be ${integer ? 'an integer ' : ''}between ${min} and ${max}`)
  }
  for (const key of ['post_service_template', 'dormant_template'] as const) {
    if (typeof normalized[key] !== 'string' || !normalized[key].trim()) errors.push(`${key} must not be empty`)
  }
  return errors.length ? { valid: false, errors } : { valid: true, errors, normalized }
}
