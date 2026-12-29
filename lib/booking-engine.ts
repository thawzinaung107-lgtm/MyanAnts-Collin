/**
 * MyanAnts Booking Engine
 * Pure business-logic layer: service matching, pricing, availability,
 * booking creation. No Messenger-specific code lives here.
 */

import { supabaseAdmin } from './supabase'
import { logRequestEvent } from './logRequestEvent'
import { getYangonTodayIso, getWeekdayIndexForIsoDate, getMondayIsoDate } from './date-helpers'
import type {
  Customer,
  Service,
  CustomerPackage,
  Booking,
  WorkerTier,
  Branch,
} from '@/types/database'

// ── Public constants ──────────────────────────────────────────────────────────

export const SHIFT_TIMES = {
  morning: '9:00 AM – 12:00 PM (မနက်ဆိုင်း)',
  noon: '2:00 PM – 5:00 PM (နေ့ဆိုင်း)',
  full_day: '9:00 AM - 5:00 PM',
} as const

export const URGENT_FEE = 15_000   // same-day booking surcharge
export const HOLIDAY_FEE = 15_000  // public holiday surcharge

export const DEFAULT_PRICING_SETTINGS = {
  urgent_fee: 15000, holiday_fee: 15000, weekend_fee: 15000,
  stack_weekend_fee_on_weekend_price: false, survey_fee: 35000,
  overtime_standard_rate: 15000, overtime_vip_rate: 22000,
}
export type PricingSettings = typeof DEFAULT_PRICING_SETTINGS

export async function getPricingSettings(): Promise<PricingSettings> {
  const settings = { ...DEFAULT_PRICING_SETTINGS }
  try {
    const { data, error } = await supabaseAdmin.from('pricing_settings').select('key, value_int, value_bool')
    if (error) return settings
    for (const row of data ?? []) {
      const key = row?.key as keyof PricingSettings
      if (!(key in settings)) continue
      if (key === 'stack_weekend_fee_on_weekend_price') {
        if (typeof row?.value_bool === 'boolean') settings[key] = row.value_bool
      } else if (typeof row?.value_int === 'number' && row.value_int >= 0) {
        settings[key] = row.value_int
      }
    }
  } catch (error) {
    console.warn('[pricing] settings unavailable', error)
  }
  return settings
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DateContext {
  isWeekend: boolean
  isHoliday: boolean
  isSameDay: boolean
  holidayName?: string
}

export interface PriceBreakdown {
  basePrice: number       // effective per-session price (package rate or single rate)
  urgentFee: number
  holidayFee: number
  addonsTotal: number
  discount: number        // savings vs single-booking (package discount)
  totalPrice: number
  packageSessionsLeft?: number
  sessionLabel?: string   // e.g. "Session 3/10"
}

/**
 * Everything needed to create a booking, encoded in quick-reply payloads
 * so we never need a server-side session store.
 */
export interface PendingPayload {
  serviceId: string
  serviceName: string          // display name for confirmation message
  durationHours: number
  tier: WorkerTier
  date: string                 // YYYY-MM-DD
  shift: 'morning' | 'noon' | 'full_day'
  township: string
  teamSize: number
  basePrice: number
  urgentFee: number
  holidayFee: number
  addonsTotal: number
  discount: number
  totalPrice: number
  packageId: string            // 'none' when not a package booking
  sessionLabel: string         // 'none' when not a package booking
  busStopId?: string
  busStopName?: string
  locationLat?: number
  locationLng?: number
  locationSource?: 'pin_drop' | 'bus_stop' | 'text_only'
}

// ── Payload encode / decode ───────────────────────────────────────────────────

/** Encode booking draft into a Messenger quick-reply payload string (≤1000 chars). */
export function encodePendingPayload(p: PendingPayload): string {
  // base64-encode to handle Unicode township names and keep the payload URL-safe
  const json = JSON.stringify(p)
  const b64 = Buffer.from(json, 'utf-8').toString('base64')
  return `CONFIRM_BOOKING|${b64}`
}

/** Decode a CONFIRM_BOOKING quick-reply payload back into a PendingPayload. */
export function decodePendingPayload(raw: string): PendingPayload | null {
  if (!raw.startsWith('CONFIRM_BOOKING|')) return null
  try {
    const b64 = raw.slice('CONFIRM_BOOKING|'.length)
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as PendingPayload
  } catch {
    return null
  }
}

// ── Customer ──────────────────────────────────────────────────────────────────

/**
 * Look up customer by Messenger PSID.
 * If not found, create a stub record so the booking flow can continue.
 * The manager can fill in the real name/phone later via the admin dashboard.
 */
export async function getOrCreateCustomer(psid: string): Promise<Customer> {
  const { data: existing } = await supabaseAdmin
    .from('customers')
    .select('*')
    .eq('messenger_psid', psid)
    .maybeSingle()

  if (existing) return existing

  // Generate a unique placeholder phone from the PSID
  const placeholderPhone = `FB-${psid.slice(0, 12)}`

  const { data: created, error } = await supabaseAdmin
    .from('customers')
    .insert({
      name: 'Messenger Customer',
      phone: placeholderPhone,
      messenger_psid: psid,
    })
    .select()
    .single()

  if (error) throw new Error(`Failed to create customer: ${error.message}`)
  return created
}

// ── Date context ──────────────────────────────────────────────────────────────

/** Return weekend / holiday / same-day flags for a given ISO date string. */
export async function getDateContext(date: string): Promise<DateContext> {
  const today = getYangonTodayIso()
  const dow = getWeekdayIndexForIsoDate(date)

  const isWeekend = dow === 0 || dow === 6
  const isSameDay = date === today

  const { data: holiday } = await supabaseAdmin
    .from('holidays')
    .select('name')
    .eq('date', date)
    .maybeSingle()

  return {
    isWeekend,
    isHoliday: !!holiday,
    isSameDay,
    holidayName: holiday?.name,
  }
}

/**
 * Return the correct price for a service on a given date.
 * If service_date is weekend or holiday → use weekend_price (if set).
 */
export function effectiveServicePrice(service: Service, ctx: DateContext): number {
  if ((ctx.isWeekend || ctx.isHoliday) && service.weekend_price !== null) {
    return service.weekend_price
  }
  return service.base_price
}

// ── 48-hour advance booking rule (8hr services only) ─────────────────────────

/**
 * Returns true if an 8hr service would violate the 48-hour advance booking rule.
 * Safe to call on 3hr services — always returns false.
 */
export function violates48HrRule(date: string, durationHours: number): boolean {
  if (durationHours < 8) return false
  // Assume morning shift (09:00) as earliest service start
  const serviceStart = new Date(`${date}T09:00:00`).getTime()
  const hoursUntil = (serviceStart - Date.now()) / 36e5
  return hoursUntil < 48
}

// ── Worker availability ───────────────────────────────────────────────────────

/**
 * Count how many workers of the required tier have declared availability
 * for `date` / `shift` and are not already assigned to another booking.
 *
 * Returns 0 if no workers are available (caller should reject the booking).
 */
export async function countAvailableWorkers(
  date: string,
  shift: 'morning' | 'noon' | 'full_day',
  tier: WorkerTier
): Promise<number> {
  const shiftForQuery: 'morning' | 'noon' = shift === 'full_day' ? 'morning' : shift
  const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const dayName = DOW_NAMES[getWeekdayIndexForIsoDate(date)]

  const weekStart = getMondayIsoDate(date)

  // Workers who have scheduled availability for that day+shift this week
  const { data: schedules } = await supabaseAdmin
    .from('worker_schedules')
    .select('worker_id')
    .eq('week_start', weekStart)
    .contains('available_days', [dayName])
    .contains('available_shifts', [shiftForQuery])

  const scheduledIds = (schedules ?? []).map((s) => s.worker_id)
  if (!scheduledIds.length) return 0

  // Filter to correct tier + active employment
  const { data: eligible } = await supabaseAdmin
    .from('workers')
    .select('id')
    .in('id', scheduledIds)
    .eq('tier', tier)
    .eq('employment_status', 'active')

  const eligibleIds = (eligible ?? []).map((w) => w.id)
  if (!eligibleIds.length) return 0

  // Find workers already assigned on this date+shift (accepted or offered)
  const { data: busyAssignments } = await supabaseAdmin
    .from('booking_assignments')
    .select('worker_id, booking:bookings!inner(service_date, shift, status)')
    .in('worker_id', eligibleIds)
    .in('assignment_status', ['offered', 'accepted'])

  // Filter to assignments that actually conflict (same date+shift, not cancelled)
  type BookingSnap = { service_date: string; shift: string; status: string }
  const busyWorkerIds = new Set(
    (busyAssignments ?? [])
      .filter((a) => {
        // Supabase returns the joined booking as an array when using !inner
        const raw = a.booking
        const b: BookingSnap | null = Array.isArray(raw)
          ? (raw[0] as BookingSnap) ?? null
          : (raw as unknown as BookingSnap) ?? null
        return (
          b &&
          b.service_date === date &&
          b.shift === shiftForQuery &&
          !['cancelled', 'completed'].includes(b.status)
        )
      })
      .map((a) => a.worker_id)
  )

  const freeWorkers = eligibleIds.filter((id) => !busyWorkerIds.has(id))
  return freeWorkers.length
}

// ── Service matching ──────────────────────────────────────────────────────────

/**
 * Match an AI-extracted service_type hint to an actual services row.
 * Normalises: VIP vs standard, 3hr vs 8hr.
 * Returns null if no active service matches.
 */
export async function findMatchingService(
  serviceTypeHint: string
): Promise<Service | null> {
  const hint = serviceTypeHint.toLowerCase()

  const isVip =
    hint.includes('vip') ||
    hint.includes('gold') ||
    hint.includes('a-player') ||
    hint.includes('ဂိုးရဲ့') // informal Myanmar
  const is8hr =
    hint.includes('8') ||
    hint.includes('all day') ||
    hint.includes('all-day') ||
    hint.includes('တစ်နေ့တာ') ||
    hint.includes('တနေ့တာ')

  const tier: WorkerTier = isVip ? 'vip' : 'standard'
  const duration = is8hr ? 8 : 3

  const { data } = await supabaseAdmin
    .from('services')
    .select('*')
    .eq('is_active', true)
    .eq('tier', tier)
    .eq('duration_hours', duration)
    .limit(1)
    .maybeSingle()

  return data
}

// ── Active package lookup ─────────────────────────────────────────────────────

/**
 * Find an active prepaid package for a customer that matches the given service.
 * Returns the soonest-expiring package, or null if the customer has no package.
 */
export async function findActivePackage(
  customerId: string,
  serviceId: string
): Promise<CustomerPackage | null> {
  const today = getYangonTodayIso()

  const { data } = await supabaseAdmin
    .from('customer_packages')
    .select('*')
    .eq('customer_id', customerId)
    .eq('service_id', serviceId)
    .eq('status', 'active')
    .gt('remaining_sessions', 0)
    .gte('expiry_date', today)
    .order('expiry_date', { ascending: true })
    .limit(1)
    .maybeSingle()

  return data
}

// ── Price calculation ─────────────────────────────────────────────────────────

export function calculatePrice(opts: {
  servicePrice: number      // base or weekend_price, after effectiveServicePrice()
  dateCtx: DateContext
  teamSize?: number
  pkg?: CustomerPackage | null
  addonsTotal?: number
  pricingSettings?: PricingSettings
  hasExplicitWeekendPrice?: boolean
}): PriceBreakdown {
  const { servicePrice, dateCtx, teamSize = 1, pkg, addonsTotal = 0, pricingSettings = DEFAULT_PRICING_SETTINGS, hasExplicitWeekendPrice = false } = opts

  let basePrice = servicePrice
  let discount = 0
  let packageSessionsLeft: number | undefined
  let sessionLabel: string | undefined

  // Package pricing overrides base price
  if (pkg) {
    const perSession = Math.round(pkg.total_amount / pkg.total_sessions)
    discount = servicePrice - perSession
    basePrice = perSession
    packageSessionsLeft = pkg.remaining_sessions - 1 // after this booking
    const usedAfter = pkg.used_sessions + 1
    sessionLabel = `Package session ${usedAfter}/${pkg.total_sessions} — ${packageSessionsLeft} remaining`
  }

  // Team pricing: full price per worker (no headcount discount)
  const teamTotal = basePrice * Math.max(1, teamSize)

  const urgentFee = dateCtx.isSameDay ? pricingSettings.urgent_fee : 0
  const holidayFee = dateCtx.isHoliday ? pricingSettings.holiday_fee
    : dateCtx.isWeekend && (!hasExplicitWeekendPrice || pricingSettings.stack_weekend_fee_on_weekend_price) ? pricingSettings.weekend_fee : 0
  const totalPrice = teamTotal + urgentFee + holidayFee + addonsTotal

  return {
    basePrice: teamTotal,
    urgentFee,
    holidayFee,
    addonsTotal,
    discount,
    totalPrice,
    packageSessionsLeft,
    sessionLabel,
  }
}

// ── Booking number ────────────────────────────────────────────────────────────

/** Generate the next MA-YYYYMMDD-NNN booking number for a given date. */
export async function generateBookingNumber(date: string): Promise<string> {
  const ds = date.replace(/-/g, '')
  if (typeof supabaseAdmin.rpc === 'function') {
    const { data, error } = await supabaseAdmin.rpc('next_booking_number', { p_date: date })
    if (!error) {
      if (typeof data === 'string' && /^MA-\d{8}-\d+$/.test(data) && data.startsWith(`MA-${ds}-`)) return data
      throw new Error('next_booking_number returned an invalid booking number')
    }
    if (error.code !== 'PGRST202' && error.code !== '42883') {
      throw new Error(`next_booking_number failed: ${error.message}`)
    }
  }

  let maxSeq = 0
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin.from('bookings')
      .select('booking_number')
      .like('booking_number', `MA-${ds}-%`)
      .order('booking_number')
      .range(offset, offset + pageSize - 1)
    if (error) throw new Error(`booking number lookup failed: ${error.message}`)
    for (const row of data ?? []) {
      const suffix = row?.booking_number?.slice(`MA-${ds}-`.length)
      if (suffix && /^\d+$/.test(suffix)) {
        const seq = Number(suffix)
        if (!Number.isSafeInteger(seq) || seq >= Number.MAX_SAFE_INTEGER) throw new Error('booking number sequence exceeds safe integer range')
        maxSeq = Math.max(maxSeq, seq)
      }
    }
    if ((data?.length ?? 0) < pageSize) break
  }
  return `MA-${ds}-${String(maxSeq + 1).padStart(3, '0')}`
}

// ── Booking creation ──────────────────────────────────────────────────────────

/**
 * Create a booking from a confirmed PendingPayload:
 * 1. INSERT with status='pending'
 * 2. UPDATE to status='pending_assignment'
 *
 * Session deduction happens on COMPLETE (completeJobDetailAction), NOT here.
 * Returns the final booking row.
 */
export async function createBooking(
  customerId: string,
  branch: Branch,
  p: PendingPayload,
  addonIds?: string[]
): Promise<Booking> {
  let bookingNumber = ''
  let booking: Booking | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    bookingNumber = await generateBookingNumber(p.date)
    const { data, error } = await supabaseAdmin
    .from('bookings')
    .insert({
      booking_number: bookingNumber,
      customer_id: customerId,
      service_id: p.serviceId,
      branch,
      service_date: p.date,
      shift: p.shift,
      team_size: p.teamSize,
      status: 'pending',
      base_price: p.basePrice,
      addons_total: p.addonsTotal,
      urgent_fee: p.urgentFee,
      holiday_fee: p.holidayFee,
      discount: p.discount,
      total_price: p.totalPrice,
      payment_status: 'pending_verification',
      cancellation_fee: 0,
      payment_method: p.packageId !== 'none' ? 'package' : 'prepaid',
      package_id: p.packageId !== 'none' ? p.packageId : null,
      bus_stop_id: p.busStopId ?? null,
      bus_stop_name: p.busStopName ?? null,
      location_lat: p.locationLat ?? null,
      location_lng: p.locationLng ?? null,
      location_source: p.locationSource ?? null,
    })
    .select()
    .single()

    if (error) {
      const isBookingNumberConflict = error.code === '23505' &&
        /\bbooking_number\b|\bbookings_booking_number_key\b/i.test(`${error.message} ${error.details ?? ''}`)
      if (isBookingNumberConflict && attempt < 2) continue
      throw new Error(`createBooking INSERT failed: ${error.message}`)
    }
    if (!data) throw new Error('createBooking INSERT failed: no booking returned')
    booking = data as Booking
    break
  }
  if (!booking) throw new Error('createBooking INSERT failed: no booking returned')

  // Step 2 — move to pending_assignment
  const { error: statusError } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'pending_assignment', updated_at: new Date().toISOString() })
    .eq('id', booking?.id)
  if (statusError) console.error('[createBooking] assignment status update failed:', statusError.message)

  // The booking is already durable. A profile sync failure must never trigger another INSERT.
  if (Number.isFinite(p.locationLat) && Number.isFinite(p.locationLng)) {
    try {
      const { error } = await supabaseAdmin.from('customers').update({
        default_bus_stop_id: p.busStopId ?? null,
        default_lat: p.locationLat,
        default_lng: p.locationLng,
        updated_at: new Date().toISOString(),
      }).eq('id', customerId)
      if (error) throw error
    } catch {
      console.error('[createBooking] customer location update failed')
    }
  }

  if (addonIds?.length) {
    try {
      for (const addonId of addonIds) {
        const { data: addonRow } = await supabaseAdmin
          .from('addons')
          .select('name, price')
          .eq('id', addonId)
          .maybeSingle()

        if (!addonRow?.name) {
          console.warn('[createBooking] addon not found, skipping junction row', addonId)
          continue
        }

        const { error: jErr } = await supabaseAdmin.from('booking_addons').insert({
          booking_id: booking.id,
          addon_id: addonId,
          addon_name: addonRow.name,
          addon_price: Number(addonRow.price ?? 0),
          quantity: 1,
        })
        if (jErr) {
          console.error('[createBooking] booking_addons insert failed:', jErr.message)
        }
      }
    } catch (e) {
      console.error('[createBooking] booking_addons junction error:', e)
    }
  }

  // NOTE: Sessions are deducted on COMPLETE (not on create) — see completeJobDetailAction.

  await logRequestEvent(supabaseAdmin, {
    request_id: booking?.id,
    event_type: 'request_created',
    actor_type: 'system',
    source: 'booking_engine',
    to_state: 'pending_assignment',
    metadata: {
      booking_number: bookingNumber,
      service_id: p?.serviceId,
      service_name: p?.serviceName,
      customer_id: customerId,
      branch,
      date: p?.date,
      shift: p?.shift,
      tier: p?.tier,
      team_size: p?.teamSize,
      total_price: p?.totalPrice,
      package_id: p?.packageId !== 'none' ? p?.packageId : null,
    },
  }).catch(err => console.error('[logRequestEvent] booking create failed:', err))

  return { ...booking, status: 'pending_assignment' }
}

// ── Available workers (full list, for admin assignment UI) ────────────────────

export interface AvailableWorker {
  id: string
  name: string
  tier: WorkerTier
  township: string | null
  phone: string
  employment_type: string
  gender: 'female' | 'male'
  hasConflict?: boolean
  conflictBookingNumber?: string | null
}

/**
 * Return workers who are:
 *  - Correct tier for the service
 *  - Active employment status
 *  - On the correct branch
 *  - Have declared availability for that date+shift
 *  - NOT already offered/accepted on that date+shift
 *  - Matching gender preference (optional — requires migration 20260326000001)
 *
 * Used by admin dashboard to populate the "Assign Worker" dropdown.
 */
export async function getAvailableWorkers(
  date: string,
  shift: 'morning' | 'noon' | 'full_day',
  tier: WorkerTier,
  branch: Branch,
  gender?: 'female' | 'male',
  includeConflicts = false,
): Promise<AvailableWorker[]> {
  const shiftForQuery: 'morning' | 'noon' = shift === 'full_day' ? 'morning' : shift
  const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const dayName = DOW_NAMES[getWeekdayIndexForIsoDate(date)]

  const weekStart = getMondayIsoDate(date)

  // Step 1: workers with schedule for that week/day/shift
  const { data: schedules } = await supabaseAdmin
    .from('worker_schedules')
    .select('worker_id')
    .eq('week_start', weekStart)
    .contains('available_days', [dayName])
    .contains('available_shifts', [shiftForQuery])

  const scheduledIds = (schedules ?? []).map((s) => s.worker_id)
  if (!scheduledIds.length) return []

  // Step 2: filter by tier + branch + active (+ optional gender)
  let workerQuery = supabaseAdmin
    .from('workers')
    .select('id, name, tier, township, phone, employment_type, gender')
    .in('id', scheduledIds)
    .eq('tier', tier)
    .eq('branch', branch)
    .eq('employment_status', 'active')

  if (gender) {
    workerQuery = workerQuery.eq('gender', gender)
  }

  const { data: eligible } = await workerQuery

  const eligibleWorkers = (eligible ?? []) as AvailableWorker[]
  const eligibleIds = eligibleWorkers.map((w) => w.id)
  if (!eligibleIds.length) return []

  // Step 3: exclude workers already offered/accepted on this date+shift
  const { data: busyAssignments } = await supabaseAdmin
    .from('booking_assignments')
    .select('worker_id, booking:bookings!inner(booking_number, service_date, shift, status)')
    .in('worker_id', eligibleIds)
    .in('assignment_status', ['offered', 'accepted'])

  type BSnap = { service_date: string; shift: string; status: string }
  const busyBookings = new Map<string, string | null>()
  for (const assignment of busyAssignments ?? []) {
    const raw = assignment?.booking
    const b: BSnap & { booking_number?: string | null } | null = Array.isArray(raw)
      ? (raw[0] as BSnap & { booking_number?: string | null }) ?? null
      : (raw as unknown as BSnap & { booking_number?: string | null }) ?? null
    if (b && b.service_date === date && b.shift === shiftForQuery &&
      !['cancelled', 'completed'].includes(b.status)) {
      busyBookings.set(assignment.worker_id, b.booking_number ?? null)
    }
  }
  const busyIds = new Set(
    (busyAssignments ?? [])
      .filter((a) => {
        const raw = a.booking
        const b: BSnap | null = Array.isArray(raw)
          ? (raw[0] as BSnap) ?? null
          : (raw as unknown as BSnap) ?? null
        return b && b.service_date === date && b.shift === shiftForQuery &&
          !['cancelled', 'completed'].includes(b.status)
      })
      .map((a) => a.worker_id)
  )

  if (includeConflicts) {
    return eligibleWorkers.map((worker) => ({
      ...worker,
      hasConflict: busyIds.has(worker.id),
      conflictBookingNumber: busyBookings.get(worker.id) ?? null,
    }))
  }
  return eligibleWorkers.filter((w) => !busyIds.has(w.id))
}

// ── Cancellation fee calculation ──────────────────────────────────────────────

/**
 * Calculate the cancellation fee per CLAUDE.md §6:
 * - Same-day cancellation: ceil(base_price / duration_hours)  = first-hour rate
 * - 1+ day ahead: 0 (free cancel)
 */
export function calcCancellationFee(
  service: Pick<Service, 'base_price' | 'duration_hours'>,
  serviceDate: string
): number {
  const today = getYangonTodayIso()
  if (serviceDate !== today) return 0
  return Math.ceil(service.base_price / service.duration_hours)
}

// ── Inquiry: fetch services + addons for price list ───────────────────────────

export interface ServiceRow {
  name: string
  tier: WorkerTier
  duration_hours: number
  base_price: number
  weekend_price: number | null
}

export interface AddonRow {
  name: string
  price: number
}

export async function fetchPricingData(): Promise<{
  services: ServiceRow[]
  addons: AddonRow[]
}> {
  const [serviceResult, addonResult] = await Promise.all([
    supabaseAdmin
      .from('services')
      .select('name, tier, duration_hours, base_price, weekend_price')
      .eq('is_active', true)
      .order('duration_hours')
      .order('tier'),
    supabaseAdmin.from('addons').select('name, price').order('price'),
  ])

  return {
    services: (serviceResult.error ? [] : serviceResult.data ?? []) as ServiceRow[],
    addons: (addonResult.error ? [] : addonResult.data ?? []) as AddonRow[],
  }
}

// ── Booking note helper ───────────────────────────────────────────────────────

export async function addBookingNote(
  bookingId: string,
  author: 'system' | 'admin' | 'ai_agent',
  content: string
): Promise<void> {
  await supabaseAdmin
    .from('booking_notes')
    .insert({ booking_id: bookingId, author, content })
}
