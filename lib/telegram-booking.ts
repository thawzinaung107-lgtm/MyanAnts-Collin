import { supabaseAdmin } from '@/lib/supabase'
import {
  calculatePrice,
  countAvailableWorkers,
  createBooking,
  effectiveServicePrice,
  findActivePackage,
  findMatchingService,
  getDateContext,
  getPricingSettings,
  SHIFT_TIMES,
  type PendingPayload,
} from '@/lib/booking-engine'
import type { Customer } from '@/types/database'
import { bookingArea, bookingLocation, type LocationFields } from '@/lib/location-prompt'

type TelegramCustomer = Customer & {
  telegram_chat_id?: string | null
  bus_stop?: string | null
}

export type TelegramLocation = { township: string; address: string; bus_stop: string }
export type TelegramProfile = {
  customer_name?: string
  phone?: string
  saved_location?: TelegramLocation
}

export interface TelegramBookingFields extends LocationFields {
  service_type?: unknown
  date?: unknown
  shift?: unknown
  township?: unknown
  bus_stop?: unknown
  address?: unknown
  team_size?: unknown
  customer_name?: unknown
  phone?: unknown
  addon_price?: unknown
  addon_type?: unknown
  addon_qty?: unknown
  addon_id?: unknown
}

export interface TelegramBookingDraft {
  customerId: string
  pendingPayload: PendingPayload
  confirmationText: string
  persistedFields: Record<string, unknown>
}

function nonEmptyString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function numberOrDefault(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Number(value) : fallback
}

export type TelegramBookingFieldKey =
  | 'service_type'
  | 'date'
  | 'shift'
  | 'township'
  | 'address'
  | 'bus_stop'
  | 'customer_name'
  | 'phone'

/** Ask order: service → date → shift → township → address/bus_stop → name → phone (last). */
const REQUIRED_BOOKING_FIELDS: Array<{ key: TelegramBookingFieldKey; label: string }> = [
  { key: 'service_type', label: 'ဝန်ဆောင်မှု အမျိုးအစား' },
  { key: 'date', label: 'ရက်' },
  { key: 'shift', label: 'အချိန်ဆိုင်း' },
  { key: 'township', label: 'မြို့နယ်' },
  { key: 'address', label: 'လိပ်စာ' },
  { key: 'bus_stop', label: 'အနီးဆုံးကားမှတ်တိုင်' },
  { key: 'customer_name', label: 'အမည်' },
  { key: 'phone', label: 'ဖုန်းနံပါတ်' },
]

function missing(fields: TelegramBookingFields, key: TelegramBookingFieldKey) {
  if (key === 'bus_stop') return !bookingLocation(fields).locationSource
  return !nonEmptyString(fields[key])
}

export function getMissingTelegramBookingFields(fields: TelegramBookingFields): string[] {
  return REQUIRED_BOOKING_FIELDS
    .filter(({ key }) => missing(fields, key))
    .map(({ label }) => label)
}

/** Booking field keys in ask order. */
export const TELEGRAM_BOOKING_FIELD_KEYS: TelegramBookingFieldKey[] =
  REQUIRED_BOOKING_FIELDS.map(({ key }) => key)

/** Map a stored `awaiting_field` value (label, or key on older rows) back to its field key. */
export function telegramBookingFieldKeyForLabel(label: unknown): TelegramBookingFieldKey | undefined {
  if (typeof label !== 'string') return undefined
  const trimmed = label.trim()
  return REQUIRED_BOOKING_FIELDS.find(({ key, label: fieldLabel }) => fieldLabel === trimmed || key === trimmed)?.key
}

/** The first field still missing, in ask order — `null` when everything is collected. */
export function getNextMissingTelegramBookingField(
  fields: TelegramBookingFields,
): { key: TelegramBookingFieldKey; label: string } | null {
  return REQUIRED_BOOKING_FIELDS.find(({ key }) => missing(fields, key)) ?? null
}

async function findTelegramCustomer(chatId: string): Promise<TelegramCustomer | null> {
  const { data, error } = await supabaseAdmin
    .from('customers')
    .select('*')
    .eq('telegram_chat_id', chatId)
    .maybeSingle()

  if (error) throw new Error(`Telegram customer lookup failed: ${error.message}`)
  return (data as TelegramCustomer | null) ?? null
}

export async function loadTelegramProfile(chatId: string): Promise<TelegramProfile | null> {
  const customer = await findTelegramCustomer(chatId)
  if (!customer?.id) return null
  const { data, error } = await supabaseAdmin.from('customer_addresses')
    .select('township,address,bus_stop').eq('customer_id', customer?.id).eq('is_default', true)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error('Default address lookup failed')
  const location = data ?? customer
  const profile: TelegramProfile = {}
  if (customer?.name && customer?.name !== 'Telegram Customer') profile.customer_name = customer?.name
  if (customer?.phone && !customer?.phone.startsWith('TG-')) profile.phone = customer?.phone
  if (location?.township && location?.address && location?.bus_stop) {
    profile.saved_location = { township: location?.township, address: location?.address, bus_stop: location?.bus_stop }
  }
  return profile
}

/** Only a completed booking should change the customer's preferred address. */
export async function saveTelegramProfile(chatId: string, customerId: string, fields: TelegramBookingFields) {
  const address = nonEmptyString(fields.address)
  const township = nonEmptyString(fields.township)
  const bus_stop = bookingLocation(fields).busStopName ?? ''
  const name = nonEmptyString(fields.customer_name)
  const phone = nonEmptyString(fields.phone)
  if (!address || !township || missing(fields, 'bus_stop')) throw new Error('Incomplete booking location')
  const profile = { address, township, ...(name && { name }), ...(phone && { phone }), updated_at: new Date().toISOString() }
  const update = (values: typeof profile & { bus_stop?: string }) => supabaseAdmin.from('customers')
    .update(values).eq('id', customerId).eq('telegram_chat_id', chatId).select('id').single()
  let result = await update({ ...profile, bus_stop })
  // Before the additive bus_stop migration, keep the stop on the default address.
  if (result.error?.code === 'PGRST204' && result.error?.message.includes('bus_stop')) {
    result = await update(profile)
  }
  if (result.error) throw new Error('Customer profile update failed')

  const { data: existing, error } = await supabaseAdmin.from('customer_addresses')
    .select('id').eq('customer_id', customerId).eq('address', address).eq('township', township)
    .order('is_default', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error('Saved address lookup failed')
  const values = { customer_id: customerId, address, township, bus_stop, is_default: true }
  const saved = existing?.id
    ? await supabaseAdmin.from('customer_addresses').update(values).eq('id', existing?.id).select('id').single()
    : await supabaseAdmin.from('customer_addresses').insert(values).select('id').single()
  if (saved.error || !saved.data?.id) throw new Error('Could not save default address')
  const { error: resetError } = await supabaseAdmin.from('customer_addresses').update({ is_default: false })
    .eq('customer_id', customerId).eq('is_default', true).neq('id', saved.data?.id)
  if (resetError) throw new Error('Could not retire previous default address')
}

/**
 * Resolve a Telegram chat to the durable customer mapping added for this channel.
 * Existing customers can be linked by their supplied phone before a new stub is made.
 */
export async function getOrCreateTelegramCustomer(
  chatId: string,
  fields: TelegramBookingFields
): Promise<TelegramCustomer> {
  const mapped = await findTelegramCustomer(chatId)
  if (mapped?.id) return mapped

  const phone = nonEmptyString(fields.phone) || `TG-${chatId}`
  const name = nonEmptyString(fields.customer_name) || 'Telegram Customer'

  if (nonEmptyString(fields.phone)) {
    const { data: byPhone, error: phoneError } = await supabaseAdmin
      .from('customers')
      .select('*')
      .eq('phone', phone)
      .maybeSingle()

    if (phoneError) throw new Error(`Telegram phone lookup failed: ${phoneError.message}`)
    if (byPhone?.id) {
      const existing = byPhone as TelegramCustomer
      if (existing.telegram_chat_id && existing.telegram_chat_id !== chatId) {
        throw new Error('This phone number is already linked to another Telegram account')
      }

      const { data: linked, error: linkError } = await supabaseAdmin
        .from('customers')
        .update({ telegram_chat_id: chatId, updated_at: new Date().toISOString() })
        .eq('id', existing?.id)
        .is('telegram_chat_id', null)
        .select('*')
        .single()

      if (linkError) throw new Error(`Telegram customer link failed: ${linkError.message}`)
      return linked as TelegramCustomer
    }
  }

  const { data: created, error: createError } = await supabaseAdmin
    .from('customers')
    .insert({
      name,
      phone,
      telegram_chat_id: chatId,
    })
    .select('*')
    .single()

  if (!createError && created?.id) return created as TelegramCustomer

  // A concurrent confirm may have created the mapping after the first lookup.
  if (createError?.code === '23505') {
    const concurrent = await findTelegramCustomer(chatId)
    if (concurrent?.id) return concurrent
  }

  throw new Error(`Telegram customer creation failed: ${createError?.message ?? 'unknown error'}`)
}

/** "2026-12-26" → "26 December 2026 (Saturday)"; empty string for an invalid date. */
export function formatDateLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  const datePart = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' })
  return `${datePart} (${weekday})`
}

/** Match Messenger: a prepaid package without add-ons needs no new payment. */
export function needsTelegramPayment(payload: Pick<PendingPayload, 'packageId' | 'addonsTotal'>): boolean {
  return payload.packageId === 'none' || payload.addonsTotal > 0
}

export function buildTelegramConfirmationText(input: {
  name: string
  serviceName: string
  teamSize: number
  date: string
  shift: 'morning' | 'noon' | 'full_day'
  township: string
  busStop: string
  address: string
  servicePrice: number
  totalPrice: number
  packageLabel?: string
  showPaymentInfo: boolean
}): string {
  const lines = [
    'Booking အတည်ပြုရန်',
    '',
    `👤 ${input.name}`,
    `📋 ${input.serviceName} x ${input.teamSize} ယောက်`,
    `📅 ${formatDateLabel(input.date)} | ${SHIFT_TIMES[input.shift]}`,
    `🏠 လိပ်စာ: ${input.address}၊ ${input.township}`,
    input.busStop ? `🚏 ကားမှတ်တိုင်: ${input.busStop}` : '📍 မြေပုံ Pin မှတ်သားပြီး',
    '───────────',
    `💰 Service: ${input.servicePrice.toLocaleString('en-US')} ks`,
  ]

  if (input.packageLabel) lines.push(`📦 ${input.packageLabel}`)

  lines.push(`စုစုပေါင်း: ${input.totalPrice.toLocaleString('en-US')} ks`)
  if (input.showPaymentInfo) lines.push('Booking အတည်ပြုပြီးမှ ငွေပေးချေနည်း ရွေးနိုင်ပါတယ်ရှင်။')

  return lines.join('\n')
}

/** Build the same service/price payload used by createBooking without duplicating pricing rules. */
export async function prepareTelegramBooking(
  chatId: string,
  fields: TelegramBookingFields,
): Promise<TelegramBookingDraft> {
  const serviceType = nonEmptyString(fields.service_type)
  const date = nonEmptyString(fields.date)
  const rawShift = nonEmptyString(fields.shift)
  const township = nonEmptyString(fields.township)
  const busStop = bookingLocation(fields).busStopName ?? ''
  const address = nonEmptyString(fields.address)
  const teamSize = Math.max(1, Math.round(numberOrDefault(fields.team_size, 1)))
  const addonPrice = Math.max(0, numberOrDefault(fields.addon_price, 0))
  const shift: PendingPayload['shift'] =
    rawShift === 'full_day' ? 'full_day' : rawShift === 'noon' ? 'noon' : 'morning'

  const service = await findMatchingService(serviceType)
  if (!service) throw new Error(`Telegram service not found: ${serviceType}`)

  const customer = await getOrCreateTelegramCustomer(chatId, fields)
  const dateCtx = await getDateContext(date)
  const servicePrice = effectiveServicePrice(service, dateCtx)
  const packageRow = await findActivePackage(customer.id, service.id)
  const priceBreakdown = calculatePrice({
    servicePrice,
    dateCtx,
    teamSize,
    pkg: packageRow,
    addonsTotal: addonPrice,
    pricingSettings: await getPricingSettings(),
    hasExplicitWeekendPrice: service.weekend_price != null,
  })

  const workerCount = await countAvailableWorkers(date, shift, service.tier)
  if (workerCount === 0) {
    throw new Error(`No workers available for ${date} ${shift}`)
  }

  const pendingPayload: PendingPayload = {
    serviceId: service.id,
    serviceName: service.name,
    durationHours: service.duration_hours,
    tier: service.tier,
    date,
    shift,
    ...bookingLocation(fields),
    township,
    teamSize,
    basePrice: priceBreakdown.basePrice,
    urgentFee: priceBreakdown.urgentFee,
    holidayFee: priceBreakdown.holidayFee,
    addonsTotal: priceBreakdown.addonsTotal,
    discount: priceBreakdown.discount,
    totalPrice: priceBreakdown.totalPrice,
    packageId: packageRow?.id ?? 'none',
    sessionLabel: priceBreakdown.sessionLabel ?? 'none',
  }

  const customerName = nonEmptyString(fields.customer_name) || customer.name || 'Telegram Customer'
  const persistedFields: Record<string, unknown> = {
    ...fields,
    service_type: serviceType,
    date,
    shift,
    township,
    bus_stop: busStop,
    address,
    team_size: teamSize,
    service_id: service.id,
    service_name: service.name,
    service_price: priceBreakdown.basePrice,
    total_price: priceBreakdown.totalPrice,
    addon_price: addonPrice,
    package_id: packageRow?.id ?? null,
  }

  return {
    customerId: customer.id,
    pendingPayload,
    persistedFields,
    confirmationText: buildTelegramConfirmationText({
      showPaymentInfo: needsTelegramPayment(pendingPayload),
      name: customerName,
      serviceName: service.name,
      teamSize,
      date,
      shift,
      township,
      busStop,
      address,
      servicePrice: priceBreakdown.basePrice,
      totalPrice: priceBreakdown.totalPrice,
      packageLabel: packageRow
        ? `Package ${(packageRow.used_sessions ?? 0) + 1}/${packageRow.total_sessions}`
        : undefined,
    }),
  }
}

export async function createTelegramBooking(
  customerId: string,
  pendingPayload: PendingPayload,
) {
  const booking = await createBooking(customerId, bookingArea(pendingPayload).branch, pendingPayload)

  if (pendingPayload.packageId !== 'none') {
    const { data: packageRow, error: packageError } = await supabaseAdmin
      .from('customer_packages')
      .select('used_sessions, total_sessions')
      .eq('id', pendingPayload.packageId)
      .eq('customer_id', customerId)
      .maybeSingle()
    if (packageError) {
      console.error('[Telegram] Package lookup failed after booking creation:', packageError.message)
    }

    if (packageRow) {
      const nextUsed = Math.min((packageRow.used_sessions ?? 0) + 1, packageRow.total_sessions ?? 0)
      const nextStatus = nextUsed >= (packageRow.total_sessions ?? 0) ? 'fully_used' : 'active'
      const { error: packageUpdateError } = await supabaseAdmin
        .from('customer_packages')
        .update({ used_sessions: nextUsed, status: nextStatus })
        .eq('id', pendingPayload.packageId)
      if (packageUpdateError) {
        console.error('[Telegram] Package session update failed after booking creation:', packageUpdateError.message)
      }
    }
  }

  return booking
}
