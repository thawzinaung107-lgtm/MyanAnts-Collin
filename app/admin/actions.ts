'use server'

import { withSlipPreviews, type SlipPreview } from '@/lib/payment-slips'
import { revalidatePath } from 'next/cache'
import { supabaseAdmin, supabaseRead } from '@/lib/supabase'
import { requireAdmin } from '@/lib/supabase-auth'
import { generateFeedbackToken } from '@/lib/feedback-token'
import { logRequestEvent } from '@/lib/logRequestEvent'
import { sendCustomerMessage } from '@/lib/send-customer-message'
import { sendMessage as sendTelegramMessage } from '@/lib/telegram'
import { withRetry } from '@/lib/supabase-retry'
import { yangonToday } from '@/lib/telegram-fallback'
import { days, monday, toGrid } from '@/app/admin/worker-schedule/schedule'
import {
  calcCancellationFee,
  createBooking,
  getAvailableWorkers,
  getOrCreateCustomer,
  type PendingPayload,
} from '@/lib/booking-engine'
import { CANCEL_FEE } from '@/lib/package-catalog'
import { setWorkerPin } from '@/lib/worker-auth'
import type { BookingStatus, AssignmentStatus, Service, Addon, Customer } from '@/types/database'

const VALID_STATUSES: BookingStatus[] = [
  'pending',
  'pending_assignment',
  'assigned',
  'in_progress',
  'completed',
  'cancelled',
]

// ── Existing: generic status update (kept for Phase 3 quick-action buttons) ───

/**
 * updateBookingStatus — generic status updater used by old quick-action buttons.
 * For structured flows use the dedicated actions below.
 */
export async function updateBookingStatus(formData: FormData) {
  await requireAdmin()
  const bookingId = formData.get('bookingId')?.toString()
  const status = formData.get('status')?.toString() as BookingStatus | undefined

  if (!bookingId || !status) throw new Error('Missing bookingId or status')
  if (!VALID_STATUSES.includes(status)) throw new Error(`Invalid status: ${status}`)

  const updatePayload: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  }

  if (status === 'cancelled') {
    updatePayload.cancelled_at = new Date().toISOString()
    updatePayload.cancelled_by = 'admin'
  }

  const { error } = await supabaseAdmin
    .from('bookings')
    .update(updatePayload)
    .eq('id', bookingId)

  if (error) throw new Error(`Failed to update booking: ${error.message}`)
  revalidatePath('/admin')
}

// ── Assign Worker ─────────────────────────────────────────────────────────────

/**
 * assignWorkerAction — Insert a booking_assignment row with status='offered'.
 * Booking status stays 'pending_assignment'; moves to 'assigned' only when the
 * worker accepts via Viber (Phase 4).
 *
 * Also writes a booking_note with Stage 1 info for the Phase-4 Viber queue.
 */
export async function assignWorkerAction(formData: FormData) {
  await requireAdmin()
  const bookingId = formData.get('bookingId')?.toString()
  const workerId = formData.get('workerId')?.toString()
  const isLead = formData.get('isLead') === 'true'

  if (!bookingId || !workerId) throw new Error('Missing bookingId or workerId')

  // Fetch booking + service to build Stage 1 note
  const { data: booking, error: bErr } = await supabaseAdmin
    .from('bookings')
    .select('id, service_date, shift, branch, payment_status, payment_confirmed_at, service:services(name, duration_hours, tier)')
    .eq('id', bookingId)
    .single()

  if (bErr || !booking) throw new Error('Booking not found')
  if (booking?.payment_status !== 'confirmed' && booking?.payment_status !== 'paid' && !booking?.payment_confirmed_at) {
    throw new Error('ငွေပေးချေမှု အတည်ပြုပြီးမှသာ Worker တာဝန်ပေးနိုင်ပါသည်')
  }

  const now = new Date().toISOString()

  // INSERT booking_assignment with status='offered' (NOT 'accepted')
  const { error: aErr } = await supabaseAdmin
    .from('booking_assignments')
    .insert({
      booking_id: bookingId,
      worker_id: workerId,
      is_lead: isLead,
      assignment_status: 'offered',
      offered_at: now,
    })

  if (aErr) throw new Error(`Failed to create assignment: ${aErr.message}`)

  // Stage 1 Viber payload note (Phase 4 will read this to send Viber DM)
  const svc = Array.isArray(booking.service) ? booking.service[0] : booking.service
  const stage1Note =
    `[VIBER_STAGE1] workerId=${workerId} ` +
    `date=${booking.service_date} shift=${booking.shift} ` +
    `service="${(svc as { name: string })?.name ?? ''}" ` +
    `branch=${booking.branch} ` +
    `offeredAt=${now}`

  await supabaseAdmin.from('booking_notes').insert({
    booking_id: bookingId,
    author: 'system',
    content: stage1Note,
  })

  revalidatePath('/admin')
}

// ── Cancel Booking ────────────────────────────────────────────────────────────

/**
 * cancelBookingAction — FormData wrapper; delegates to cancelBookingDetailAction.
 * cancelType auto-detected from service_date inside the delegate.
 *
 * Preserves throw-on-error contract for legacy callers (CancelDialog).
 */
export async function cancelBookingAction(formData: FormData) {
  await requireAdmin()
  const bookingId = formData.get('bookingId')?.toString()
  const reason = formData.get('cancelReason')?.toString() as CancellationReason | undefined
  if (!bookingId) throw new Error('Missing bookingId')
  const result = await cancelBookingDetailAction(bookingId, undefined, reason ?? 'other')
  if (!result.ok) throw new Error(result.message)
}

// ── Mark Complete ─────────────────────────────────────────────────────────────

/**
 * markCompleteAction — FormData wrapper; delegates to completeJobDetailAction.
 * DEPRECATED — use completeJobWithRatingAction instead.
 * All complete flows should go through rating modal.
 */
export async function markCompleteAction(formData: FormData) {
  await requireAdmin()
  const bookingId = formData.get('bookingId')?.toString()
  if (!bookingId) throw new Error('Missing bookingId')
  await completeJobDetailAction(bookingId)
}

// ── New Booking (admin form) ──────────────────────────────────────────────────

/**
 * createAdminBookingAction — Called from NewBookingForm.
 * Reuses createBooking() from booking-engine — no logic duplication.
 */
export async function createAdminBookingAction(formData: FormData) {
  await requireAdmin()
  const phone = formData.get('phone')?.toString()?.trim()
  const serviceId = formData.get('serviceId')?.toString()
  const date = formData.get('date')?.toString()
  const shift = formData.get('shift')?.toString() as 'morning' | 'noon'
  const teamSize = parseInt(formData.get('teamSize')?.toString() ?? '1', 10)
  const addonsTotal = parseInt(formData.get('addonsTotal')?.toString() ?? '0', 10)
  const township = formData.get('township')?.toString() ?? ''
  const address = formData.get('address')?.toString() ?? ''
  const branch = formData.get('branch')?.toString() as 'yangon' | 'mandalay'
  const totalPrice = parseInt(formData.get('totalPrice')?.toString() ?? '0', 10)
  const basePrice = parseInt(formData.get('basePrice')?.toString() ?? '0', 10)
  const urgentFee = parseInt(formData.get('urgentFee')?.toString() ?? '0', 10)
  const holidayFee = parseInt(formData.get('holidayFee')?.toString() ?? '0', 10)
  const discount = parseInt(formData.get('discount')?.toString() ?? '0', 10)
  const packageId = formData.get('packageId')?.toString() ?? 'none'
  const sessionLabel = formData.get('sessionLabel')?.toString() ?? 'none'
  const specialNotes = formData.get('specialNotes')?.toString() ?? ''
  const paymentChannel = formData.get('paymentChannel')?.toString()?.trim() ?? ''
  const paymentRef = formData.get('paymentRef')?.toString()?.trim() ?? ''
  const addonIdsJson = formData.get('addonIds')?.toString() ?? '[]'
  let addonIds: string[] = []
  try {
    const parsed = JSON.parse(addonIdsJson)
    if (Array.isArray(parsed)) addonIds = parsed.filter((x) => typeof x === 'string')
  } catch {
    addonIds = []
  }

  if (!phone || !serviceId || !date || !shift || !branch) {
    throw new Error('Missing required fields')
  }
  if (!paymentChannel) {
    throw new Error('ငွေပေးချေနည်း ရွေးပေးပါ')
  }

  // Get/create customer
  let customer = await (async () => {
    const { data } = await supabaseAdmin
      .from('customers')
      .select('*')
      .eq('phone', phone)
      .maybeSingle()
    return data
  })()

  if (!customer) {
    const name = formData.get('customerName')?.toString() ?? 'Admin Customer'
    const { data, error } = await supabaseAdmin
      .from('customers')
      .insert({ name, phone, township: township || null, address: address || null, branch })
      .select()
      .single()
    if (error) throw new Error(`Failed to create customer: ${error.message}`)
    customer = data
  } else if (township || address) {
    // Update township/address if provided
    await supabaseAdmin
      .from('customers')
      .update({ township: township || null, address: address || null })
      .eq('id', customer.id)
  }

  // Fetch service to get name + tier for PendingPayload
  const { data: service, error: sErr } = await supabaseAdmin
    .from('services')
    .select('id, name, duration_hours, tier')
    .eq('id', serviceId)
    .single()

  if (sErr || !service) throw new Error('Service not found')

  // Build PendingPayload and call createBooking (no logic duplication)
  const payload: PendingPayload = {
    serviceId: service.id,
    serviceName: service.name,
    durationHours: service.duration_hours,
    tier: service.tier as 'standard' | 'vip',
    date,
    shift,
    township,
    teamSize,
    basePrice,
    urgentFee,
    holidayFee,
    addonsTotal,
    discount,
    totalPrice,
    packageId,
    sessionLabel,
  }

  const booking = await createBooking(customer.id, branch, payload, addonIds)

  const now = new Date().toISOString()
  await supabaseAdmin
    .from('bookings')
    .update({
      special_notes: specialNotes || null,
      payment_channel: paymentChannel,
      payment_ref: paymentRef || null,
      payment_confirmed_at: now,
      updated_at: now,
    })
    .eq('id', booking.id)

  // Auto-notify customer: booking confirmed
  await sendCustomerMessage(
    booking?.id,
    'booking_confirmed',
    `MyanAnts - Booking Confirmed ✅\nBooking #${booking?.booking_number}\nDate: ${date}\nTime: ${shift === 'morning' ? '9:00 AM' : '2:00 PM'}\nWorker assign ပြီးတာနဲ့ ထပ်အကြောင်းကြားပါမယ်`
  ).catch(err => console.error('[sendCustomerMessage] booking confirmed failed:', err))

  revalidatePath('/admin')
  return { bookingNumber: booking.booking_number, bookingId: booking.id, customerId: customer.id }
}

/** Insert a new customer (e.g. Package modal when lookup returns no match). */
export async function createCustomerAction(data: {
  name: string
  phone: string
  branch: string
  township?: string
  address?: string
}): Promise<Customer> {
  await requireAdmin()
  const name = data.name?.trim()
  const phone = data.phone?.trim()
  const branch = data.branch?.trim()
  if (!name) throw new Error('အမည် ဖြည့်ပေးပါ')
  if (!phone) throw new Error('ဖုန်းနံပါတ် ဖြည့်ပေးပါ')
  if (branch !== 'yangon' && branch !== 'mandalay') throw new Error('Branch မမှန်ပါ')

  const { data: row, error } = await supabaseAdmin
    .from('customers')
    .insert({
      name,
      phone,
      branch,
      township: data.township?.trim() || null,
      address: data.address?.trim() || null,
    })
    .select()
    .single()

  if (error) throw new Error(`Customer မဖန်တီးနိုင်ပါ: ${error.message}`)
  revalidatePath('/admin')
  return row as Customer
}

// ── Worker Actions ─────────────────────────────────────────────────────────

export async function getWorkers() {
  await requireAdmin()
  return withRetry(async () => {
    const { data, error } = await supabaseRead
      .from('workers')
      .select('id, name, phone, viber_id, gender, branch, employment_type, tier, township, work_status, employment_status, payment_method, payment_account')
      .order('name', { ascending: true })
    if (error) throw new Error(`Failed to fetch workers: ${error.message}`)
    return data ?? []
  })
}

export async function getWorkerAvailabilityToday(): Promise<{
  available: number
  total: number
}> {
  await requireAdmin()
  const today = yangonToday()
  const day = days[(new Date(today).getUTCDay() + 6) % 7]
  const [workersResult, schedulesResult] = await Promise.all([
    supabaseRead
      .from('workers')
      .select('id')
      .eq('employment_status', 'active'),
    supabaseRead
      .from('worker_schedules')
      .select('id, worker_id, available_days, available_shifts')
      .eq('week_start', monday(today))
      .contains('available_days', [day]),
  ])

  if (workersResult.error) throw new Error('Worker စာရင်း ဖတ်မရပါ')
  if (schedulesResult.error) throw new Error('အချိန်ဇယား ဖတ်မရပါ')
  const activeWorkerIds = new Set((workersResult.data ?? []).map((worker) => worker?.id).filter(Boolean))
  const total = activeWorkerIds.size
  const schedules = (schedulesResult.data ?? []).filter((row) =>
    activeWorkerIds.has(row?.worker_id) && row?.available_days?.includes(day)
  )
  const available = Object.values(toGrid(schedules)).filter(slots => slots.length).length
  return { available, total }
}

export async function createWorkerAction(payload: {
  name: string
  phone: string
  viber_id: string | null
  gender: 'male' | 'female'
  branch: 'yangon' | 'mandalay'
  employment_type: 'part_time' | 'full_time'
  tier: 'standard' | 'vip'
  township: string | null
  work_status: 'available' | 'on_job' | 'off'
  employment_status: 'active' | 'inactive'
  payment_method: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank'
  payment_account: string | null
}) {
  await requireAdmin()
  const { error } = await supabaseAdmin.from('workers').insert(payload)
  if (error) throw new Error(`Failed to create worker: ${error.message}`)
  revalidatePath('/admin/workers')
  revalidatePath('/admin/worker-schedule')
}

export async function updateWorkerAction(
  id: string,
  payload: Partial<{
    name: string
    phone: string
    viber_id: string | null
    gender: 'male' | 'female'
    branch: 'yangon' | 'mandalay'
    employment_type: 'part_time' | 'full_time'
    tier: 'standard' | 'vip'
    township: string | null
    work_status: 'available' | 'on_job' | 'off'
    employment_status: 'active' | 'inactive'
    payment_method: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank'
    payment_account: string | null
  }>
) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('workers')
    .update(payload)
    .eq('id', id)
  if (error) throw new Error(`Failed to update worker: ${error.message}`)
  revalidatePath('/admin/workers')
  revalidatePath('/admin/worker-schedule')
}

export async function setWorkerPinAdminAction(workerId: string, pin: string) {
  await requireAdmin()
  await setWorkerPin(workerId, pin)
  revalidatePath(`/admin/workers/${workerId}`)
  return { ok: true }
}

export async function deleteWorkerAction(id: string) {
  await requireAdmin()
  // Soft delete: set employment_status = 'inactive'
  const { error } = await supabaseAdmin
    .from('workers')
    .update({ employment_status: 'inactive' })
    .eq('id', id)
  if (error) throw new Error(`Failed to delete worker: ${error.message}`)
  revalidatePath('/admin/workers')
  revalidatePath('/admin/worker-schedule')
}

type ComplaintLevel = 1 | 2 | 3

export async function submitComplaintAction(payload: {
  worker_id: string
  booking_id?: string | null
  level: ComplaintLevel
  description: string
}) {
  await requireAdmin()
  const workerId = payload?.worker_id
  const level = Number(payload?.level ?? 0) as ComplaintLevel
  const description = payload?.description?.trim()
  const bookingId = payload?.booking_id ?? null
  if (!workerId) throw new Error('worker_id required')
  if (![1, 2, 3].includes(level)) throw new Error('level invalid')
  if (!description) throw new Error('description required')

  const fineAmount = level === 1 ? 2000 : level === 2 ? 5000 : 0
  const complaintStatus = level === 3 ? 'investigating' : 'open'

  const { error: insErr } = await supabaseAdmin
    .from('worker_complaints')
    .insert({
      booking_id: bookingId,
      worker_id: workerId,
      level,
      description,
      fine: fineAmount,
      status: complaintStatus,
    } as any)
  if (insErr) throw new Error(`Complaint insert failed: ${insErr.message}`)

  const { data: workerRow } = await supabaseAdmin
    .from('workers')
    .select('id, total_earnings')
    .eq('id', workerId)
    .maybeSingle()
  const currentEarnings = Number(workerRow?.total_earnings ?? 0)

  const workerUpdate: Record<string, unknown> = {
    total_earnings: Math.max(0, currentEarnings - fineAmount),
  }
  if (level === 3) {
    workerUpdate.employment_status = 'inactive'
    workerUpdate.work_status = 'off'
  }

  const { error: wErr } = await supabaseAdmin
    .from('workers')
    .update(workerUpdate as any)
    .eq('id', workerId)
  if (wErr) throw new Error(`Worker update failed: ${wErr.message}`)

  revalidatePath('/admin/workers')
  revalidatePath(`/admin/workers/${workerId}`)
  revalidatePath('/admin/bookings')
  if (bookingId) revalidatePath(`/admin/bookings/${bookingId}`)

  return {
    level,
    fineAmount,
    suspended: level === 3,
  }
}

export async function resolveComplaintAction(payload: {
  complaint_id: string
  action_taken: string
  reactivate_worker?: boolean
}) {
  await requireAdmin()
  const complaintId = payload?.complaint_id
  const actionTaken = payload?.action_taken?.trim()
  if (!complaintId) throw new Error('complaint_id required')
  if (!actionTaken) throw new Error('action_taken required')

  const { data: complaint, error: cErr } = await supabaseAdmin
    .from('worker_complaints')
    .select('id, worker_id, status')
    .eq('id', complaintId)
    .maybeSingle()
  if (cErr || !complaint) throw new Error('Complaint not found')

  const { error: updErr } = await supabaseAdmin
    .from('worker_complaints')
    .update({
      status: 'resolved',
      action_taken: actionTaken,
    } as any)
    .eq('id', complaintId)
  if (updErr) throw new Error(`Resolve failed: ${updErr.message}`)

  if (payload?.reactivate_worker && complaint?.worker_id) {
    const { error: wErr } = await supabaseAdmin
      .from('workers')
      .update({
        employment_status: 'active',
        work_status: 'available',
      } as any)
      .eq('id', complaint.worker_id)
    if (wErr) throw new Error(`Worker re-activate failed: ${wErr.message}`)
  }

  revalidatePath('/admin/workers')
  if (complaint?.worker_id) revalidatePath(`/admin/workers/${complaint.worker_id}`)
  return { ok: true }
}

// ── Booking Detail Types ──────────────────────────────────────────────────────

export type BookingDetailRow = SlipPreview & {
  telegram_payment_method?: string | null
  bus_stop_name: string | null
  location_source: string | null
  location_lat: number | null
  location_lng: number | null
  id: string
  booking_number: string
  customer_id: string
  service_id: string
  branch: string
  service_date: string
  shift: 'morning' | 'noon'
  team_size: number
  status: BookingStatus
  base_price: number
  addons_total: number
  urgent_fee: number
  holiday_fee: number
  discount: number
  total_price: number
  cancellation_fee: number
  payment_method: string
  payment_channel: string | null
  payment_ref: string | null
  payment_status: string | null
  payment_confirmed_at: string | null
  worker_sms_sent: boolean | null
  worker_sms_sent_at: string | null
  worker_sms_sent_by: string | null
  customer_sms_sent: boolean | null
  customer_sms_sent_at: string | null
  customer_sms_sent_by: string | null
  feedback_link_token: string | null
  feedback_received_at: string | null
  feedback_link_sent_at: string | null
  package_id: string | null
  special_notes: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  created_at: string
  updated_at: string
  customer: {
    id: string
    name: string
    phone: string
    township: string | null
    address: string | null
    bus_stop?: string | null
  } | null
  service: {
    id: string
    name: string
    duration_hours: number
    tier: string
  } | null
  assignments: Array<{
    id: string
    worker_id: string
    is_lead: boolean
    assignment_status: AssignmentStatus
    offered_at: string | null
    worker: {
      id: string
      name: string
      tier: string
      township: string | null
    } | null
  }>
}

export type ActiveWorker = {
  id: string
  name: string
  tier: string
  township: string | null
  branch: string
}

// ── Booking Detail Actions ────────────────────────────────────────────────────

export async function getBookingByIdAction(id: string): Promise<BookingDetailRow | null> {
  await requireAdmin()
  return withRetry(async () => {
    const { data, error } = await supabaseRead
      .from('bookings')
      .select(`
        id, booking_number, customer_id, service_id, branch, service_date, shift, team_size, status,
        base_price, addons_total, urgent_fee, holiday_fee, discount, total_price, cancellation_fee,
        payment_method, payment_channel, payment_ref, payment_status, payment_confirmed_at,
        worker_sms_sent, worker_sms_sent_at, worker_sms_sent_by,
        customer_sms_sent, customer_sms_sent_at, customer_sms_sent_by,
        feedback_link_token, feedback_received_at, feedback_link_sent_at, package_id, special_notes,
        cancelled_at, cancelled_by, created_at, updated_at, payment_slip_path, telegram_payment_method,
        bus_stop_name, location_source, location_lat, location_lng,
        customer:customers(id, name, phone, township, address),
        requests:service_requests(address:collected_fields_json->>address,township:collected_fields_json->>township,bus_stop:collected_fields_json->>bus_stop),
        service:services(id, name, duration_hours, tier),
        assignments:booking_assignments(
          id, worker_id, is_lead, assignment_status, offered_at,
          worker:workers(id, name, tier, township)
        )
      `)
      .eq('id', id)
      .single()
    if (error) {
      // PGRST116 = no rows: legitimate "not found" → return null
      if (error.code === 'PGRST116') return null
      console.error('[getBookingByIdAction]', error.message)
      throw new Error(`getBookingByIdAction read failed: ${error.message}`)
    }
    const [booking] = await withSlipPreviews([data as unknown as BookingDetailRow & { payment_slip_path?: string | null }])
    // Show the location booked then, even if the customer has since moved.
    const snapshot = data?.requests?.find((r: { address?: string }) => r?.address)
    if (snapshot && booking?.customer) {
      booking.customer.address = snapshot?.address
      booking.customer.township = snapshot?.township ?? booking.customer?.township
      booking.customer.bus_stop = snapshot?.bus_stop
    }
    return booking
  })
}

export type BookingAddonRow = {
  id: string
  addon_id: string
  addon_name: string
  addon_price: number
  quantity: number
}

export async function getBookingAddonsAction(bookingId: string): Promise<BookingAddonRow[]> {
  await requireAdmin()
  if (!bookingId) return []
  const { data, error } = await supabaseRead
    .from('booking_addons')
    .select('id, addon_id, addon_name, addon_price, quantity')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('[getBookingAddonsAction]', error.message)
    return []
  }
  return (data ?? []).map((row) => ({
    id: String(row?.id ?? ''),
    addon_id: String(row?.addon_id ?? ''),
    addon_name: String(row?.addon_name ?? ''),
    addon_price: Number(row?.addon_price ?? 0),
    quantity: Number(row?.quantity ?? 1),
  }))
}

export async function markWorkerSmsSentAction(
  bookingId: string
): Promise<{
  success: boolean; error?: string }> {
  const user = await requireAdmin()
  if (!bookingId) return { success: false, error: 'Booking ID မရှိပါ' }

  const now = new Date().toISOString()
  const { error } = await supabaseAdmin
    .from('bookings')
    .update({
      worker_sms_sent: true,
      worker_sms_sent_at: now,
      worker_sms_sent_by: user?.id ?? null,
      updated_at: now,
    })
    .eq('id', bookingId)

  if (error) return { success: false, error: error.message }
  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  return { success: true }
}

export async function markCustomerSmsSentAction(
  bookingId: string
): Promise<{
  success: boolean; error?: string }> {
  const user = await requireAdmin()
  if (!bookingId) return { success: false, error: 'Booking ID မရှိပါ' }

  const now = new Date().toISOString()
  const { error } = await supabaseAdmin
    .from('bookings')
    .update({
      customer_sms_sent: true,
      customer_sms_sent_at: now,
      customer_sms_sent_by: user?.id ?? null,
      updated_at: now,
    })
    .eq('id', bookingId)

  if (error) return { success: false, error: error.message }
  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  return { success: true }
}

// ── Payment Confirmation ──────────────────────────────────────────────────────

async function notifyTelegramPayment(bookingId: string, bookingNumber: string): Promise<void> {
  // Use the originating request, since the same customer may book through other channels.
  const signal = AbortSignal.timeout(3000)
  const { data, error } = await supabaseAdmin
    .from('service_requests')
    .select('reply_channel_user_id')
    .eq('booking_id', bookingId)
    .eq('source_channel', 'telegram')
    .eq('reply_channel', 'telegram')
    .abortSignal(signal)
    .maybeSingle()
  if (error) throw new Error('Telegram payment recipient lookup failed')
  if (!data) return
  const chatId = data?.reply_channel_user_id?.trim()
  if (!chatId) throw new Error('Missing Telegram payment recipient')
  await sendTelegramMessage(chatId, `Booking #${bookingNumber}\nငွေလက်ခံရရှိပါပြီရှင်။ ကျေးဇူးတင်ပါတယ်ရှင်။`, undefined, signal)
}

async function notifyTelegramWorkerAssignment(
  bookingId: string,
  bookingNumber: string,
  workerName: string,
  serviceDate: string,
  shift: string | null | undefined,
): Promise<void> {
  const signal = AbortSignal.timeout(3000)
  const { data, error } = await supabaseAdmin
    .from('service_requests')
    .select('reply_channel_user_id')
    .eq('booking_id', bookingId)
    .eq('source_channel', 'telegram')
    .eq('reply_channel', 'telegram')
    .abortSignal(signal)
    .maybeSingle()
  if (error) throw new Error('Telegram assignment recipient lookup failed')
  const chatId = data?.reply_channel_user_id?.trim()
  if (!chatId) return
  const time = shift === 'morning' ? '9:00 AM – 12:00 PM' : '2:00 PM – 5:00 PM'
  await sendTelegramMessage(
    chatId,
    `Booking #${bookingNumber}\nWorker: ${workerName}\n${serviceDate}\n${time} မှာ ရောက်ပါမယ်ရှင်။`,
    undefined,
    signal,
  )
}

export async function confirmPaymentAction(
  bookingId: string,
  payload: { payment_channel: string; payment_ref?: string }
): Promise<void> {
  await requireAdmin()
  if (!payload.payment_channel) throw new Error('ငွေပေးချေနည်း ရွေးပါ')
  const now = new Date().toISOString()
  const { data: confirmed, error } = await supabaseAdmin
    .from('bookings')
    .update({
      payment_channel: payload.payment_channel,
      payment_ref: payload.payment_ref?.trim() || null,
      payment_status: 'confirmed',
      payment_confirmed_at: now,
      updated_at: now,
    })
    .eq('id', bookingId)
    .is('payment_confirmed_at', null)
    .select('booking_number')
    .maybeSingle()
  if (error) throw new Error(`ငွေလက်ခံမှတ်တမ်း မသိမ်းနိုင်ပါ: ${error.message}`)
  // A concurrent confirmation already claimed this payment.
  if (!confirmed) return
  await logRequestEvent(supabaseAdmin, {
    request_id: bookingId,
    event_type: 'status_change',
    from_state: 'payment_pending',
    to_state: 'payment_confirmed',
    actor_type: 'ops',
    source: 'dashboard',
    metadata: {
      payment_channel: payload?.payment_channel,
      payment_ref: payload?.payment_ref ?? null,
      confirmed_at: now,
    },
  }).catch(err => console.error('[logRequestEvent] payment confirm failed:', err))
  try {
    await notifyTelegramPayment(bookingId, confirmed?.booking_number)
  } catch {
    console.error('[Telegram] Payment notification failed', { bookingId })
  }
  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
}

export async function getActiveWorkersAction(): Promise<ActiveWorker[]> {
  await requireAdmin()
  return withRetry(async () => {
    const { data, error } = await supabaseRead
      .from('workers')
      .select('id, name, tier, township, branch')
      .eq('employment_status', 'active')
      .order('name', { ascending: true })
    if (error) throw new Error(`Failed to fetch workers: ${error.message}`)
    return (data ?? []) as ActiveWorker[]
  })
}

const MAX_DAILY_ASSIGN_HOURS = 12

async function updateWorkerWorkStatusFromActiveBookings(workerId: string) {
  if (!workerId) return

  const { data: activeAssignments, error: aErr } = await supabaseAdmin
    .from('booking_assignments')
    .select('booking_id')
    .eq('worker_id', workerId)
    .in('assignment_status', ['accepted', 'offered'])

  if (aErr) throw new Error(`Failed to check worker assignments: ${aErr.message}`)

  const activeBookingIds = Array.from(
    new Set((activeAssignments ?? []).map((row) => row?.booking_id).filter(Boolean))
  ) as string[]

  let hasActiveBooking = false
  if (activeBookingIds.length > 0) {
    const { data: activeBookings, error: bErr } = await supabaseAdmin
      .from('bookings')
      .select('id')
      .in('id', activeBookingIds)
      .in('status', ['assigned', 'in_progress'])
      .limit(1)
    if (bErr) throw new Error(`Failed to check worker booking status: ${bErr.message}`)
    hasActiveBooking = (activeBookings?.length ?? 0) > 0
  }

  const nextStatus: 'available' | 'on_job' = hasActiveBooking ? 'on_job' : 'available'
  const { error: wErr } = await supabaseAdmin
    .from('workers')
    .update({ work_status: nextStatus })
    .eq('id', workerId)
  if (wErr) throw new Error(`Failed to update worker work_status: ${wErr.message}`)
}

type ServiceDurationRow = { duration_hours: number } | { duration_hours: number }[] | null

function durationFromBookingServiceJoin(service: ServiceDurationRow): number {
  const row = Array.isArray(service) ? service[0] : service
  return Number(row?.duration_hours ?? 0) || 0
}

export async function assignWorkerDetailAction(bookingId: string, workerId: string) {
  await requireAdmin()
  const { data: bookingRow, error: bookErr } = await supabaseAdmin
    .from('bookings')
    .select(
      `
      id,
      booking_number,
      service_date,
      shift,
      branch,
      payment_status,
      payment_confirmed_at,
      service:services ( duration_hours, tier )
    `
    )
    .eq('id', bookingId)
    .maybeSingle()

  if (bookErr) throw new Error(`Failed to load booking: ${bookErr.message}`)
  if (!bookingRow) throw new Error('Booking not found')
  if (bookingRow?.payment_status !== 'confirmed' && bookingRow?.payment_status !== 'paid' && !bookingRow?.payment_confirmed_at) {
    throw new Error('ငွေပေးချေမှု အတည်ပြုပြီးမှသာ Worker တာဝန်ပေးနိုင်ပါသည်')
  }
  if (!bookingRow?.service_date || !bookingRow?.shift || !bookingRow?.branch) {
    throw new Error('Booking ရက်စွဲ / အဆိုင်း / branch မပြည့်စုံပါ')
  }
  const serviceRow = Array.isArray(bookingRow?.service) ? bookingRow.service[0] : bookingRow.service
  const candidates = await getAvailableWorkers(
    bookingRow.service_date,
    bookingRow.shift as 'morning' | 'noon' | 'full_day',
    String(serviceRow?.tier ?? 'standard') as 'standard' | 'vip',
    bookingRow.branch as 'yangon' | 'mandalay',
    undefined,
    true,
  )
  if (!candidates.some((worker) => worker?.id === workerId)) {
    throw new Error('ရွေးထားသော Worker သည် ဒီရက် / အဆိုင်းအတွက် schedule မရှိပါ')
  }

  const newDuration = durationFromBookingServiceJoin(
    bookingRow.service as ServiceDurationRow
  )

  const { data: workerAssignRows, error: waErr } = await supabaseAdmin
    .from('booking_assignments')
    .select('booking_id')
    .eq('worker_id', workerId)
    .neq('assignment_status', 'rejected')

  if (waErr) throw new Error(`Failed to check worker schedule: ${waErr.message}`)

  const otherBookingIds = Array.from(
    new Set(
      (workerAssignRows ?? [])
        .map((r) => r.booking_id)
        .filter((id) => id && id !== bookingId)
    )
  )

  let usedHoursOnDate = 0
  if (otherBookingIds.length > 0) {
    const { data: otherBookings, error: obErr } = await supabaseAdmin
      .from('bookings')
      .select(
        `
        id,
        service_date,
        status,
        service:services ( duration_hours )
      `
      )
      .in('id', otherBookingIds)

    if (obErr) throw new Error(`Failed to load worker bookings: ${obErr.message}`)

    for (const b of otherBookings ?? []) {
      if (b.service_date !== bookingRow.service_date) continue
      if (b.status === 'cancelled') continue
      usedHoursOnDate += durationFromBookingServiceJoin(b.service as ServiceDurationRow)
    }
  }

  if (usedHoursOnDate + newDuration > MAX_DAILY_ASSIGN_HOURS) {
    throw new Error(
      `ဒီ worker အတွက် ${bookingRow.service_date} မှာ စုစုပေါင်း ${usedHoursOnDate} နာရီ ရှိပြီးသား။ ဤ booking ${newDuration} နာရီ ထပ်ထည့်လို့ ${MAX_DAILY_ASSIGN_HOURS} နာရီ ကျော်ပါတယ်။`
    )
  }

  const now = new Date().toISOString()

  const { data: leadRows, error: selErr } = await supabaseAdmin
    .from('booking_assignments')
    .select('id')
    .eq('booking_id', bookingId)
    .eq('is_lead', true)
    .order('created_at', { ascending: true })

  if (selErr) throw new Error(`Failed to read assignments: ${selErr.message}`)

  if (leadRows && leadRows.length > 0) {
    const keepId = leadRows[0].id
    if (leadRows.length > 1) {
      const { error: delErr } = await supabaseAdmin
        .from('booking_assignments')
        .delete()
        .in(
          'id',
          leadRows.slice(1).map((r) => r.id)
        )
      if (delErr) throw new Error(`Failed to clean duplicate lead assignments: ${delErr.message}`)
    }
    const { error: uErr } = await supabaseAdmin
      .from('booking_assignments')
      .update({
        worker_id: workerId,
        assignment_status: 'accepted',
        offered_at: now,
        responded_at: now,
      })
      .eq('id', keepId)
    if (uErr) throw new Error(`Failed to assign worker: ${uErr.message}`)
  } else {
    const { error: aErr } = await supabaseAdmin.from('booking_assignments').insert({
      booking_id: bookingId,
      worker_id: workerId,
      is_lead: true,
      assignment_status: 'accepted',
      offered_at: now,
      responded_at: now,
    })
    if (aErr) throw new Error(`Failed to assign worker: ${aErr.message}`)
  }

  const { error: bErr } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'assigned', updated_at: now })
    .eq('id', bookingId)

  if (bErr) throw new Error(`Failed to update booking status: ${bErr.message}`)

  await logRequestEvent(supabaseAdmin, {
    request_id: bookingId,
    event_type: 'assignment_completed',
    to_state: 'assigned',
    actor_type: 'ops',
    actor_id: workerId,
    source: 'dashboard',
    metadata: {
      worker_id: workerId,
      service_date: bookingRow?.service_date,
      shift: bookingRow?.shift,
      duration_hours: durationFromBookingServiceJoin(bookingRow?.service as any),
      used_hours_before: usedHoursOnDate,
    },
  }).catch(err => console.error('[logRequestEvent] assignment failed:', err))

  // Auto-notify customer: worker assigned
  const assignedWorkerName = await (async () => {
    const { data: w } = await supabaseAdmin
      .from('workers')
      .select('name, phone')
      .eq('id', workerId)
      .maybeSingle()
    return { name: w?.name ?? 'Worker', phone: w?.phone ?? '' }
  })()
  await sendCustomerMessage(
    bookingId,
    'worker_assigned',
    `MyanAnts - Worker Assigned 👩‍🔧\nBooking #${bookingId}\nWorker: ${assignedWorkerName?.name}\nPhone: ${assignedWorkerName?.phone}\n${bookingRow?.service_date} ${bookingRow?.shift === 'morning' ? '9:00 AM' : '2:00 PM'} မှာ ရောက်ပါမယ်`
  ).catch(err => console.error('[sendCustomerMessage] worker assigned failed:', err))

  try {
    await notifyTelegramWorkerAssignment(
      bookingId,
      String(bookingRow?.booking_number ?? bookingId),
      assignedWorkerName?.name ?? 'Worker',
      String(bookingRow?.service_date ?? ''),
      bookingRow?.shift,
    )
  } catch (err) {
    console.error('[Telegram] Worker assignment notification failed', { bookingId, err })
  }

  await updateWorkerWorkStatusFromActiveBookings(workerId)

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  revalidatePath('/admin/assignments')
}

export async function acceptWorkerAssignmentAction(bookingId: string, assignmentId: string) {
  await requireAdmin()
  const now = new Date().toISOString()

  const { error: aErr } = await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'accepted', responded_at: now })
    .eq('id', assignmentId)

  if (aErr) throw new Error(`Failed to accept assignment: ${aErr.message}`)

  const { error: bErr } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'assigned', updated_at: now })
    .eq('id', bookingId)

  if (bErr) throw new Error(`Failed to update booking status: ${bErr.message}`)

  const { data: assignment } = await supabaseAdmin
    .from('booking_assignments')
    .select('worker_id')
    .eq('id', assignmentId)
    .maybeSingle()
  if (assignment?.worker_id) {
    await updateWorkerWorkStatusFromActiveBookings(assignment.worker_id)
  }

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
}

export async function rejectWorkerAssignmentAction(bookingId: string, assignmentId: string) {
  await requireAdmin()
  const now = new Date().toISOString()

  const { error: aErr } = await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'rejected', responded_at: now })
    .eq('id', assignmentId)

  if (aErr) throw new Error(`Failed to reject assignment: ${aErr.message}`)

  const { error: bErr } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'pending', updated_at: now })
    .eq('id', bookingId)

  if (bErr) throw new Error(`Failed to update booking status: ${bErr.message}`)

  const { data: assignment } = await supabaseAdmin
    .from('booking_assignments')
    .select('worker_id')
    .eq('id', assignmentId)
    .maybeSingle()
  if (assignment?.worker_id) {
    await updateWorkerWorkStatusFromActiveBookings(assignment.worker_id)
  }

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
}

export async function startJobAction(bookingId: string) {
  await requireAdmin()
  const now = new Date().toISOString()

  const { error } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'in_progress', updated_at: now })
    .eq('id', bookingId)

  if (error) throw new Error(`Failed to start job: ${error.message}`)

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
}

function scheduledAtFromBooking(serviceDate: string, shift: 'morning' | 'noon'): string {
  const time = shift === 'morning' ? '09:00:00' : '14:00:00'
  return new Date(`${serviceDate}T${time}+06:30`).toISOString()
}

async function getAssignedWorkerForBooking(bookingId: string): Promise<{
  workerId: string
  scheduledHours: number
  scheduledAt: string
}> {
  const { data: booking, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      id, service_date, shift, status,
      service:services(duration_hours),
      assignments:booking_assignments(id, worker_id, is_lead, assignment_status)
    `)
    .eq('id', bookingId)
    .single()
  if (error || !booking) throw new Error('Booking not found')

  const assignments = (booking.assignments ?? []) as Array<{
    worker_id?: string | null
    is_lead?: boolean | null
    assignment_status?: string | null
  }>
  const assigned =
    assignments.find((a) => a?.is_lead && a?.worker_id && ['accepted', 'offered'].includes(a?.assignment_status ?? '')) ??
    assignments.find((a) => a?.worker_id && a?.assignment_status === 'accepted') ??
    assignments.find((a) => a?.worker_id && a?.assignment_status === 'offered') ??
    null
  if (!assigned?.worker_id) throw new Error('Assigned worker မရှိပါ')

  const svc = Array.isArray(booking.service) ? booking.service[0] : booking.service
  const scheduledHours = Number(svc?.duration_hours ?? 3) || 3
  const scheduledAt = scheduledAtFromBooking(
    booking?.service_date ?? new Date().toISOString().split('T')[0],
    (booking?.shift as 'morning' | 'noon') ?? 'morning'
  )
  return { workerId: assigned.worker_id, scheduledHours, scheduledAt }
}

export async function markWorkerArrivedAction(bookingId: string): Promise<{
  isLate: boolean }> {
  await requireAdmin()
  const nowIso = new Date().toISOString()
  const ctx = await getAssignedWorkerForBooking(bookingId)
  const scheduledTs = new Date(ctx.scheduledAt).getTime()
  const arrivedTs = new Date(nowIso).getTime()
  const diffMin = (arrivedTs - scheduledTs) / 60000
  const isLate = diffMin > 30
  const lateFine = isLate ? 2000 : 0

  const { data: existing } = await supabaseAdmin
    .from('worker_shifts')
    .select('id, total_earning')
    .eq('booking_id', bookingId)
    .eq('worker_id', ctx.workerId)
    .maybeSingle()

  const nextTotal = Math.max(0, Number(existing?.total_earning ?? 0) - lateFine)

  if (existing?.id) {
    const { error: updErr } = await supabaseAdmin
      .from('worker_shifts')
      .update({
        scheduled_at: ctx.scheduledAt,
        arrived_at: nowIso,
        status: isLate ? 'late' : 'arrived',
        fines: lateFine,
        total_earning: nextTotal,
      } as any)
      .eq('id', existing.id)
    if (updErr) throw new Error(`Arrived update failed: ${updErr.message}`)
  } else {
    const { error: insErr } = await supabaseAdmin
      .from('worker_shifts')
      .insert({
        booking_id: bookingId,
        worker_id: ctx.workerId,
        scheduled_hours: ctx.scheduledHours,
        actual_hours: 0,
        overtime_hours: 0,
        base_pay: 0,
        overtime_pay: 0,
        travel_allowance: 0,
        bonus: 0,
        fines: lateFine,
        total_earning: Math.max(0, 0 - lateFine),
        status: isLate ? 'late' : 'arrived',
        scheduled_at: ctx.scheduledAt,
        arrived_at: nowIso,
      } as any)
    if (insErr) throw new Error(`Arrived insert failed: ${insErr.message}`)
  }

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  revalidatePath('/admin/assignments')
  return { isLate }
}

export async function markWorkerNoShowAction(bookingId: string): Promise<{
  terminated: boolean
  noShowCount: number
}> {
  await requireAdmin()
  const nowIso = new Date().toISOString()
  const ctx = await getAssignedWorkerForBooking(bookingId)

  const { data: existing } = await supabaseAdmin
    .from('worker_shifts')
    .select('id')
    .eq('booking_id', bookingId)
    .eq('worker_id', ctx.workerId)
    .maybeSingle()

  if (existing?.id) {
    const { error: updErr } = await supabaseAdmin
      .from('worker_shifts')
      .update({
        status: 'no_show',
        fines: 10000,
        total_earning: 0,
        scheduled_at: ctx.scheduledAt,
      } as any)
      .eq('id', existing.id)
    if (updErr) throw new Error(`No-show update failed: ${updErr.message}`)
  } else {
    const { error: insErr } = await supabaseAdmin
      .from('worker_shifts')
      .insert({
        booking_id: bookingId,
        worker_id: ctx.workerId,
        scheduled_hours: ctx.scheduledHours,
        actual_hours: 0,
        overtime_hours: 0,
        base_pay: 0,
        overtime_pay: 0,
        travel_allowance: 0,
        bonus: 0,
        fines: 10000,
        total_earning: 0,
        status: 'no_show',
        scheduled_at: ctx.scheduledAt,
      } as any)
    if (insErr) throw new Error(`No-show insert failed: ${insErr.message}`)
  }

  await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'no_show', responded_at: nowIso } as any)
    .eq('booking_id', bookingId)
    .eq('worker_id', ctx.workerId)
    .in('assignment_status', ['accepted', 'offered'])

  const { error: bookingErr } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'pending', updated_at: nowIso })
    .eq('id', bookingId)
  if (bookingErr) throw new Error(`Booking status rollback failed: ${bookingErr.message}`)

  const { data: w } = await supabaseAdmin
    .from('workers')
    .select('id, no_show_count, total_earnings')
    .eq('id', ctx.workerId)
    .maybeSingle()
  const nextNoShow = Number(w?.no_show_count ?? 0) + 1
  const terminated = nextNoShow >= 2
  const workerUpdate: Record<string, unknown> = {
    no_show_count: nextNoShow,
    total_earnings: Math.max(0, Number(w?.total_earnings ?? 0) - 10000),
  }
  if (terminated) {
    workerUpdate.employment_status = 'inactive'
    workerUpdate.work_status = 'off'
  }
  const { error: workerErr } = await supabaseAdmin
    .from('workers')
    .update(workerUpdate as any)
    .eq('id', ctx.workerId)
  if (workerErr) throw new Error(`Worker no-show update failed: ${workerErr.message}`)

  if (!terminated) {
    await updateWorkerWorkStatusFromActiveBookings(ctx.workerId)
  }

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  revalidatePath('/admin/assignments')
  revalidatePath('/admin/workers')
  return { terminated, noShowCount: nextNoShow }
}

export async function completeJobDetailAction(bookingId: string) {
  await requireAdmin()
  // P0.3 SMS Hard Gate — check before any DB work
  const { data: smsCheck, error: smsCheckErr } = await supabaseAdmin
    .from('bookings')
    .select('worker_sms_sent, customer_sms_sent, status')
    .eq('id', bookingId)
    .single()

  if (smsCheckErr || !smsCheck) {
    throw new Error('Booking မရှာတွေ့ပါ')
  }

  if (smsCheck?.status === 'completed') {
    throw new Error('ပြီးပြီသား booking')
  }

  if (!smsCheck?.worker_sms_sent || !smsCheck?.customer_sms_sent) {
    const missing: string[] = []
    if (!smsCheck?.worker_sms_sent) missing.push('Worker SMS')
    if (!smsCheck?.customer_sms_sent) missing.push('Customer SMS')
    throw new Error(`Complete မလုပ်နိုင်ပါ — ${missing.join(' + ')} မပို့ရသေးပါ`)
  }

  const now = new Date().toISOString()
  const { data: assignedRows } = await supabaseAdmin
    .from('booking_assignments')
    .select('worker_id, assignment_status')
    .eq('booking_id', bookingId)
    .in('assignment_status', ['accepted', 'offered'])

  const affectedWorkerIds = Array.from(
    new Set((assignedRows ?? []).map((r) => r?.worker_id).filter(Boolean))
  ) as string[]

  // Fetch booking — guard against double-complete
  const { data: booking, error: fetchErr } = await supabaseAdmin
    .from('bookings')
    .select('id, package_id, status')
    .eq('id', bookingId)
    .single()

  if (fetchErr || !booking) throw new Error('Booking not found')
  if (booking.status === 'completed') {
    throw new Error('Booking is already completed')
  }

  // ── Prepaid session deduct BEFORE marking booking completed ──
  // Schema: remaining_sessions is GENERATED AS (total_sessions - used_sessions) STORED — only used_sessions is writable.
  // Coerce with Number() so PostgREST string/bigint values never string-concat ("0" + 1 → "01").
  let packageRollback:
    | { packageId: string; used_sessions: number; status: string }
    | null = null

  if (booking.package_id) {
    const { data: pkg, error: pErr } = await supabaseAdmin
      .from('customer_packages')
      .select('id, used_sessions, total_sessions, status')
      .eq('id', booking.package_id)
      .maybeSingle()

    if (pErr) throw new Error(`Package lookup failed: ${pErr.message}`)
    if (!pkg) {
      throw new Error('Linked package not found for this prepaid booking')
    }
    if (pkg.status !== 'active') {
      throw new Error('Cannot complete: prepaid package is not active')
    }

    const used = Number(pkg.used_sessions ?? 0)
    const total = Number(pkg.total_sessions ?? 0)
    if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) {
      throw new Error('Invalid package session counts')
    }
    if (used >= total) {
      throw new Error('No prepaid sessions remaining on this package')
    }

    const newUsed = used + 1
    const newStatus = newUsed >= total ? 'fully_used' : 'active'

    const { error: uErr } = await supabaseAdmin
      .from('customer_packages')
      .update({ used_sessions: newUsed, status: newStatus })
      .eq('id', booking.package_id)

    if (uErr) {
      throw new Error(`Failed to deduct package session: ${uErr.message}`)
    }

    packageRollback = {
      packageId: booking.package_id,
      used_sessions: used,
      status: pkg.status,
    }
  }

  // Update booking status
  const { error: bErr } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'completed', updated_at: now })
    .eq('id', bookingId)

  if (bErr) {
    if (packageRollback) {
      await supabaseAdmin
        .from('customer_packages')
        .update({
          used_sessions: packageRollback.used_sessions,
          status: packageRollback.status,
        })
        .eq('id', packageRollback.packageId)
    }
    throw new Error(`Failed to complete booking: ${bErr.message}`)
  }

  // Update assignments
  await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'completed' })
    .eq('booking_id', bookingId)
    .in('assignment_status', ['accepted', 'offered'])

  for (const workerId of affectedWorkerIds) {
    await updateWorkerWorkStatusFromActiveBookings(workerId)
  }

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  revalidatePath('/admin/packages')
  revalidatePath('/admin/customers')

  // NEW: After status set to 'completed', generate feedback token
  // C1 Decision PL-1 Option B: token assignment is internal-only; function return shape preserved (void).
  // Shadowing rename: `booking` → `completedBooking` (existing `const booking` declared at L1236 in same scope).
  const { data: completedBooking } = await supabaseAdmin
    .from('bookings')
    .select('booking_number, assignments:booking_assignments(is_lead, worker_id)')
    .eq('id', bookingId)
    .single()

  if (!completedBooking) throw new Error('Booking not found')

  const lead = completedBooking.assignments?.find((a: any) => a.is_lead === true)
  if (!lead) {
    // Mark complete but no token (survey cannot be sent without lead worker)
    // Existing complete logic already ran — this is just a warning, not a failure
    console.warn(`[completeJobDetailAction] No lead worker for booking ${bookingId} — survey unavailable`)
    return
  }

  if (!completedBooking.booking_number) {
    console.warn(`[completeJobDetailAction] booking_number missing for booking ${bookingId} — skipping token generation`)
    return
  }

  const token = generateFeedbackToken(completedBooking.booking_number)

  const { error: tokenErr } = await supabaseAdmin
    .from('bookings')
    .update({ feedback_link_token: token })
    .eq('id', bookingId)

  if (tokenErr) {
    console.error('[completeJobDetailAction] Token generation failed:', tokenErr)
    // Booking already marked complete — token failure is non-fatal
    return
  }
}

type CompletionRatingPayload = {
  rating: number
  actual_hours: number
  overtime_hours: number
  supply_pickup: boolean
  notes?: string
}

export async function getCompletionContextAction(bookingId: string): Promise<{
  hasWorker: boolean
  workerId: string | null
  scheduledHours: number
}> {
  await requireAdmin()
  const { data: booking, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      id,
      service:services(duration_hours),
      assignments:booking_assignments(worker_id, is_lead, assignment_status)
    `)
    .eq('id', bookingId)
    .single()

  if (error || !booking) throw new Error('Booking not found')
  const assignments = (booking.assignments ?? []) as Array<{
    worker_id?: string | null
    is_lead?: boolean | null
    assignment_status?: string | null
  }>
  const assigned =
    assignments.find((a) => a?.is_lead && a?.worker_id && a?.assignment_status !== 'rejected') ??
    assignments.find((a) => a?.worker_id && a?.assignment_status === 'accepted') ??
    assignments.find((a) => a?.worker_id && a?.assignment_status === 'offered') ??
    null

  const svc = Array.isArray(booking.service) ? booking.service[0] : booking.service
  return {
    hasWorker: !!assigned?.worker_id,
    workerId: assigned?.worker_id ?? null,
    scheduledHours: Number(svc?.duration_hours ?? 3) || 3,
  }
}

export async function completeJobWithRatingAction(
  bookingId: string,
  payload: CompletionRatingPayload
): Promise<{
  totalEarning: number
  lowRatingAlert: boolean
  streakBonusApplied: boolean
}> {
  await requireAdmin()
  const rating = Number(payload?.rating ?? 0)
  const actualHours = Number(payload?.actual_hours ?? 0)
  const overtimeHours = Number(payload?.overtime_hours ?? 0)
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) throw new Error('Rating မမှန်ပါ')
  if (!Number.isFinite(actualHours) || actualHours <= 0) throw new Error('Actual hours မမှန်ပါ')
  if (!Number.isFinite(overtimeHours) || overtimeHours < 0) throw new Error('Overtime hours မမှန်ပါ')

  const context = await getCompletionContextAction(bookingId)
  if (!context?.workerId) {
    await completeJobDetailAction(bookingId)
    return { totalEarning: 0, lowRatingAlert: false, streakBonusApplied: false }
  }

  await completeJobDetailAction(bookingId)

  const RATE = 3500
  const basePay = Math.round(actualHours * RATE)
  const overtimePay = Math.round(overtimeHours * RATE)
  const travelAllowance = payload?.supply_pickup ? 4000 : 0
  let bonus = rating === 5 ? 2000 : 0
  const fines = rating <= 2 ? 2000 : 0

  const { data: workerRow } = await supabaseAdmin
    .from('workers')
    .select('id, total_shifts, total_earnings, streak_count')
    .eq('id', context.workerId)
    .maybeSingle()

  const prevShifts = Number((workerRow as any)?.total_shifts ?? 0)
  const prevEarnings = Number((workerRow as any)?.total_earnings ?? 0)
  const prevStreak = Number((workerRow as any)?.streak_count ?? 0)
  const nextStreak = rating === 5 ? prevStreak + 1 : 0
  const streakBonusApplied = rating === 5 && nextStreak > 0 && nextStreak % 5 === 0
  if (streakBonusApplied) {
    bonus += 5000
  }

  const totalEarning = basePay + overtimePay + travelAllowance + bonus - fines

  const { error: shiftErr } = await supabaseAdmin
    .from('worker_shifts')
    .insert({
      booking_id: bookingId,
      worker_id: context.workerId,
      scheduled_hours: context.scheduledHours,
      actual_hours: actualHours,
      overtime_hours: overtimeHours,
      base_pay: basePay,
      overtime_pay: overtimePay,
      travel_allowance: travelAllowance,
      bonus,
      fines,
      total_earning: totalEarning,
      status: 'completed',
    })
  if (shiftErr) throw new Error(`worker_shifts insert failed: ${shiftErr.message}`)

  const { error: feedbackErr } = await supabaseAdmin
    .from('worker_feedback')
    .insert({
      booking_id: bookingId,
      worker_id: context.workerId,
      rating,
      notes: payload?.notes?.trim() || null,
    })
  if (feedbackErr) throw new Error(`worker_feedback insert failed: ${feedbackErr.message}`)

  await supabaseAdmin.from('booking_notes').insert({
    booking_id: bookingId,
    author: 'admin',
    content: JSON.stringify({
      type: 'service_rating',
      stars: rating,
      note: payload?.notes?.trim() || null,
      worker_id: context.workerId,
    }),
  }).then(({ error: noteErr }) => {
    if (noteErr) console.error('[booking_notes] rating insert failed:', noteErr.message)
  })

  const { data: ratingsRows } = await supabaseAdmin
    .from('worker_feedback')
    .select('rating')
    .eq('worker_id', context.workerId)
  const avgRating =
    ratingsRows && ratingsRows.length > 0
      ? ratingsRows.reduce((sum, r: any) => sum + Number(r?.rating ?? 0), 0) / ratingsRows.length
      : rating

  const { error: workerErr } = await supabaseAdmin
    .from('workers')
    .update({
      total_shifts: prevShifts + 1,
      total_earnings: prevEarnings + totalEarning,
      streak_count: nextStreak,
      avg_rating: Number(avgRating.toFixed(2)),
    } as any)
    .eq('id', context.workerId)
  if (workerErr) throw new Error(`workers update failed: ${workerErr.message}`)

  revalidatePath(`/admin/bookings/${bookingId}`)
  revalidatePath('/admin')
  revalidatePath('/admin/assignments')
  revalidatePath('/admin/workers')
  revalidatePath('/admin/packages')
  revalidatePath('/admin/customers')

  await logRequestEvent(supabaseAdmin, {
    request_id: bookingId,
    event_type: 'status_change',
    to_state: 'completed',
    actor_type: 'ops',
    source: 'dashboard',
    metadata: {
      worker_id: context?.workerId,
      rating: payload?.rating,
      actual_hours: payload?.actual_hours,
      overtime_hours: payload?.overtime_hours,
      total_earning: totalEarning,
      streak_bonus: streakBonusApplied,
      low_rating_alert: rating <= 2,
      supply_pickup: payload?.supply_pickup,
    },
  }).catch(err => console.error('[logRequestEvent] complete failed:', err))

  return {
    totalEarning,
    lowRatingAlert: rating <= 2,
    streakBonusApplied,
  }
}

// ── Form Data Actions (used by modal NewBookingForm) ─────────────────────────

export async function getServicesAction(): Promise<Service[]> {
  await requireAdmin()
  const { data } = await supabaseRead
    .from('services')
    .select('id, name, duration_hours, tier, base_price, weekend_price, is_active')
    .eq('is_active', true)
    .order('duration_hours', { ascending: true })
    .order('tier', { ascending: true })
  return (data ?? []) as Service[]
}

export async function getAddonsAction(): Promise<Addon[]> {
  await requireAdmin()
  const { data } = await supabaseRead
    .from('addons')
    .select('id, name, price')
    .order('price', { ascending: true })
  return (data ?? []) as Addon[]
}

/**
 * cancelBookingDetailAction — Cancel a booking with correct fee logic.
 *
 * Prepaid (package_id present):
 *   advance = free (session NOT deducted — job never happened)
 *   urgent  = flat 20,000 cancel fee
 *   cancelType auto-detected from service_date when not passed
 *
 * 1-time (no package_id):
 *   existing calcCancellationFee logic (same-day = first-hour rate; ahead = 0)
 *
 * Sessions are NEVER deducted on cancel.
 */
export type CancelResult =
  | { ok: true; cancellation_fee: number }
  | {
      ok: false
      code: 'rls_denied' | 'booking_not_found' | 'already_cancelled' | 'timeout' | 'unknown'
      message: string
    }

export type CancellationReason = 'customer_cancelled' | 'no_worker_available' | 'other'

export async function cancelBookingDetailAction(
  bookingId: string,
  cancelType?: 'advance' | 'urgent',
  reason: CancellationReason = 'other'
): Promise<CancelResult> {
  await requireAdmin()
  const now = new Date().toISOString()

  try {
    // Race guard: read current row, classify "not found" / "already cancelled" before any UPDATE.
    const { data: booking, error: bFetchErr } = await supabaseAdmin
      .from('bookings')
      .select(`
        id, service_date, package_id, status,
        service:services(base_price, duration_hours, tier)
      `)
      .eq('id', bookingId)
      .single()

    if (bFetchErr) {
      if (bFetchErr.code === 'PGRST116') {
        return { ok: false, code: 'booking_not_found', message: 'Booking not found' }
      }
      if (bFetchErr.code === '42501') {
        return { ok: false, code: 'rls_denied', message: bFetchErr.message }
      }
      console.error('[cancelBookingDetailAction] fetch failed:', bFetchErr)
      return { ok: false, code: 'unknown', message: bFetchErr.message }
    }
    if (!booking) {
      return { ok: false, code: 'booking_not_found', message: 'Booking not found' }
    }
    if (booking?.status === 'cancelled') {
      return { ok: false, code: 'already_cancelled', message: 'Already cancelled' }
    }

    const svcRaw = (Array.isArray(booking.service) ? booking.service[0] : booking.service) as
      | { tier: string; base_price: number; duration_hours: number } | null

    let fee = 0

    if (booking?.package_id) {
      const today = new Date().toISOString().split('T')[0]
      const effective = cancelType ?? (booking.service_date <= today ? 'urgent' : 'advance')
      if (effective === 'urgent') {
        // Flat cancel fee per business rule (Apr 2026)
        fee = CANCEL_FEE
      }
    } else {
      fee = svcRaw ? calcCancellationFee(svcRaw, booking.service_date) : 0
    }

    const { error } = await supabaseAdmin
      .from('bookings')
      .update({
        status: 'cancelled',
        cancelled_at: now,
        cancelled_by: 'admin',
        cancellation_fee: fee,
        updated_at: now,
      })
      .eq('id', bookingId)

    if (error) {
      if (error.code === '42501') {
        return { ok: false, code: 'rls_denied', message: error.message }
      }
      console.error('[cancelBookingDetailAction] update failed:', error)
      return { ok: false, code: 'unknown', message: error.message }
    }

    await logRequestEvent(supabaseAdmin, {
      request_id: bookingId,
      event_type: 'status_change',
      from_state: booking?.status ?? 'unknown',
      to_state: 'cancelled',
      actor_type: 'ops',
      source: 'dashboard',
      reason_code: reason,
      metadata: {
        cancellation_fee: fee,
        service_date: booking?.service_date,
        is_same_day: booking?.service_date === new Date().toISOString().split('T')[0],
        is_package: !!booking?.package_id,
        cancel_type: cancelType ?? null,
        cancellation_reason: reason,
      },
    }).catch(err => console.error('[logRequestEvent] cancel failed:', err))

    await supabaseAdmin
      .from('booking_assignments')
      .update({ assignment_status: 'rejected', responded_at: now })
      .eq('booking_id', bookingId)
      .in('assignment_status', ['offered', 'accepted'])

    const { data: affectedRows } = await supabaseAdmin
      .from('booking_assignments')
      .select('worker_id')
      .eq('booking_id', bookingId)
      .in('assignment_status', ['rejected', 'no_show', 'completed'])

    const workerIds = Array.from(
      new Set((affectedRows ?? []).map((r) => r?.worker_id).filter(Boolean))
    ) as string[]
    for (const workerId of workerIds) {
      await updateWorkerWorkStatusFromActiveBookings(workerId)
    }

    revalidatePath(`/admin/bookings/${bookingId}`)
    revalidatePath('/admin')
    revalidatePath('/admin/packages')
    revalidatePath('/admin/customers')

    return { ok: true, cancellation_fee: fee }
  } catch (err) {
    console.error('[cancelBookingDetailAction] failed:', err)
    const msg = err instanceof Error ? err.message : String(err)
    if (err instanceof Error && (err.name === 'AbortError' || /timeout/i.test(err.message))) {
      return { ok: false, code: 'timeout', message: msg }
    }
    return { ok: false, code: 'unknown', message: msg }
  }
}

// ── Package Expiry Check ──────────────────────────────────────────────────────

/**
 * checkExpiredPackages — auto-expire packages past their expiry_date.
 * Called at the top of server components that render package data
 * (packages/page.tsx, customers/[id]/page.tsx).
 * DB constraint: status only allows 'active' | 'expired' | 'fully_used'.
 */
export async function checkExpiredPackages() {
  await requireAdmin()
  const today = new Date().toISOString().split('T')[0]
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('expiry_date', today)
  if (error) console.error('Failed to expire packages:', error.message)
}

// ── Customer Address Actions ──────────────────────────────────────────────────

export async function getCustomerAddresses(customerId: string) {
  await requireAdmin()
  const { data } = await supabaseRead
    .from('customer_addresses')
    .select('*')
    .eq('customer_id', customerId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })
  return data ?? []
}

export async function createCustomerAddress(data: {
  customer_id: string
  label: string
  address: string
  township?: string | null
  is_default?: boolean
  contact_name?: string | null
  contact_phone?: string | null
}) {
  await requireAdmin()
  // If setting as default, unset all other defaults for this customer first
  if (data.is_default) {
    await supabaseAdmin
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', data.customer_id)
  }
  const { data: newAddr, error } = await supabaseAdmin
    .from('customer_addresses')
    .insert(data)
    .select()
    .single()
  if (error) throw new Error(`Failed to create address: ${error.message}`)
  return newAddr
}

export async function deleteCustomerAddress(id: string) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('customer_addresses')
    .delete()
    .eq('id', id)
  if (error) throw new Error(`Failed to delete address: ${error.message}`)
}

// ── Worker Status Toggle ───────────────────────────────────────────────────────

/**
 * toggleWorkerStatusAction — Activate or deactivate a worker.
 * Uses employment_status (NOT status). Workers table has no updated_at column.
 */
export async function toggleWorkerStatusAction(
  workerId: string,
  newStatus: 'active' | 'inactive',
) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('workers')
    .update({ employment_status: newStatus })
    .eq('id', workerId)
  if (error) throw new Error(`Failed to update worker status: ${error.message}`)
  revalidatePath('/admin/workers')
  revalidatePath('/admin/worker-schedule')
  revalidatePath('/admin')
}

// ── Customer CRUD ─────────────────────────────────────────────────────────────

export async function addCustomerAction(data: {
  name: string
  phone: string
  township: string | null
  branch: string | null
  notes: string | null
  address?: string | null
}) {
  await requireAdmin()
  // Phone duplicate check
  const { data: existing } = await supabaseAdmin
    .from('customers')
    .select('id')
    .eq('phone', data.phone)
    .maybeSingle()
  if (existing) throw new Error('ဤ ဖုန်းနံပါတ် မှတ်ပုံတင်ပြီးသား ဖြစ်ပါသည်')

  const { data: inserted, error } = await supabaseAdmin.from('customers').insert(data).select('id').single()
  if (error) throw new Error(`Failed to create customer: ${error.message}`)
  revalidatePath('/admin/customers')
  return { id: inserted.id }
}

export async function updateCustomerAction(
  id: string,
  data: {
    name: string
    phone: string
    township: string | null
    branch: string | null
    notes: string | null
    address?: string | null
  },
) {
  await requireAdmin()
  // Phone duplicate check (exclude self)
  const { data: existing } = await supabaseAdmin
    .from('customers')
    .select('id')
    .eq('phone', data.phone)
    .neq('id', id)
    .maybeSingle()
  if (existing) throw new Error('ဤ ဖုန်းနံပါတ် မှတ်ပုံတင်ပြီးသား ဖြစ်ပါသည်')

  const { error } = await supabaseAdmin
    .from('customers')
    .update(data)
    .eq('id', id)
  if (error) throw new Error(`Failed to update customer: ${error.message}`)
  revalidatePath('/admin/customers')
  revalidatePath(`/admin/customers/${id}`)
}

export async function archiveCustomerAction(id: string) {
  await requireAdmin()
  // Pre-check: no active packages
  const { data: activePkgs } = await supabaseAdmin
    .from('customer_packages')
    .select('id')
    .eq('customer_id', id)
    .eq('status', 'active')
  if (activePkgs && activePkgs.length > 0) {
    throw new Error('Active package ရှိနေသောကြောင့် archive မပြုနိုင်ပါ')
  }

  // Pre-check: no upcoming bookings
  const today = new Date().toISOString().split('T')[0]
  const { data: upcoming } = await supabaseAdmin
    .from('bookings')
    .select('id')
    .eq('customer_id', id)
    .gte('service_date', today)
    .not('status', 'in', '(cancelled,completed)')
  if (upcoming && upcoming.length > 0) {
    throw new Error('Upcoming booking ရှိနေသောကြောင့် archive မပြုနိုင်ပါ')
  }

  // Soft delete via notes prefix
  const { data: customer } = await supabaseAdmin
    .from('customers')
    .select('notes')
    .eq('id', id)
    .maybeSingle()
  const newNotes = '[ARCHIVED] ' + (customer?.notes ?? '')

  const { error } = await supabaseAdmin
    .from('customers')
    .update({ notes: newNotes })
    .eq('id', id)
  if (error) throw new Error(`Failed to archive customer: ${error.message}`)

  revalidatePath('/admin/customers')
  revalidatePath(`/admin/customers/${id}`)
}

// ── Package Edit Actions ──────────────────────────────────────────────────────

export async function updatePackageNotesAction(id: string, notes: string | null) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ notes })
    .eq('id', id)
  if (error) throw new Error(`Failed to update package: ${error.message}`)
  revalidatePath('/admin/packages')
  revalidatePath('/admin/customers')
}

export async function extendPackageExpiryAction(id: string, newExpiry: string) {
  await requireAdmin()
  if (!newExpiry) throw new Error('Expiry date is required')
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ expiry_date: newExpiry })
    .eq('id', id)
  if (error) throw new Error(`Failed to extend package expiry: ${error.message}`)
  revalidatePath('/admin/packages')
  revalidatePath('/admin/customers')
}

export async function addPackageSessionsAction(id: string, additionalSessions: number) {
  await requireAdmin()
  if (!Number.isInteger(additionalSessions) || additionalSessions < 1) {
    throw new Error('Sessions must be a positive integer')
  }
  const { data: pkg, error: fetchErr } = await supabaseAdmin
    .from('customer_packages')
    .select('total_sessions, status')
    .eq('id', id)
    .maybeSingle()
  if (fetchErr || !pkg) throw new Error('Package not found')

  const newTotal = Number(pkg.total_sessions) + additionalSessions
  // Re-activate if fully_used (sessions were added back)
  const newStatus = pkg.status === 'expired' ? 'expired' : 'active'

  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ total_sessions: newTotal, status: newStatus })
    .eq('id', id)
  if (error) throw new Error(`Failed to add sessions: ${error.message}`)
  revalidatePath('/admin/packages')
  revalidatePath('/admin/customers')
}

export async function pausePackageAction(packageId: string) {
  await requireAdmin()
  const { data: pkg, error: fetchErr } = await supabaseAdmin
    .from('customer_packages')
    .select('id, status')
    .eq('id', packageId)
    .maybeSingle()
  if (fetchErr || !pkg) throw new Error('Package not found')
  if (pkg?.status !== 'active') throw new Error('Active package သာ ရပ်ဆိုင်းနိုင်ပါတယ်')

  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({
      status: 'paused',
      paused_at: new Date().toISOString(),
    })
    .eq('id', packageId)
  if (error) throw new Error(`Failed to pause package: ${error.message}`)

  revalidatePath('/admin/packages')
  return { success: true }
}

export async function cancelPackageAction(packageId: string, reason: string, notes?: string) {
  await requireAdmin()
  const { data: pkg, error: fetchErr } = await supabaseAdmin
    .from('customer_packages')
    .select('id, status')
    .eq('id', packageId)
    .maybeSingle()
  if (fetchErr || !pkg) throw new Error('Package not found')
  if (!['active', 'paused'].includes(pkg?.status ?? '')) {
    throw new Error('ဒီ package ကို ဖျက်သိမ်းလို့ မရပါ')
  }

  const now = new Date()
  const today = now.toISOString().split('T')[0]
  const { data: bookingRows, error: bErr } = await supabaseAdmin
    .from('bookings')
    .select('id')
    .eq('package_id', packageId)
    .gte('service_date', today)
    .not('status', 'in', '(completed,cancelled,in_progress)')
  if (bErr) throw new Error(`Failed to load package bookings: ${bErr.message}`)

  for (const booking of bookingRows ?? []) {
    if (booking?.id) {
      const result = await cancelBookingDetailAction(booking.id)
      if (!result.ok && result.code !== 'already_cancelled') {
        throw new Error(`Failed to cancel booking ${booking.id}: ${result.message}`)
      }
    }
  }

  const { error: updErr } = await supabaseAdmin
    .from('customer_packages')
    .update({
      status: 'cancelled',
      cancelled_at: now.toISOString(),
      cancel_reason: reason,
      cancel_notes: notes?.trim() || null,
    })
    .eq('id', packageId)
  if (updErr) throw new Error(`Failed to cancel package: ${updErr.message}`)

  revalidatePath('/admin/packages')
  return { success: true, cancelledBookingsCount: bookingRows?.length ?? 0 }
}

export async function reactivatePackageAction(packageId: string) {
  await requireAdmin()
  const { data: pkg, error: fetchErr } = await supabaseAdmin
    .from('customer_packages')
    .select('id, status, expiry_date, remaining_sessions')
    .eq('id', packageId)
    .maybeSingle()
  if (fetchErr || !pkg) throw new Error('Package not found')
  if (pkg?.status !== 'paused') throw new Error('Paused package သာ ပြန်ဖွင့်နိုင်ပါတယ်')

  const today = new Date().toISOString().split('T')[0]
  if ((pkg?.expiry_date ?? '') < today) {
    throw new Error('Package expired ဖြစ်နေပါတယ်၊ ပြန်ဖွင့်လို့ မရပါ')
  }
  if (Number(pkg?.remaining_sessions ?? 0) <= 0) {
    throw new Error('Session ကျန်မရှိတော့ပါ')
  }

  const { error: updErr } = await supabaseAdmin
    .from('customer_packages')
    .update({
      status: 'active',
      paused_at: null,
    })
    .eq('id', packageId)
  if (updErr) throw new Error(`Failed to reactivate package: ${updErr.message}`)

  revalidatePath('/admin/packages')
  return { success: true }
}

// ── Customer + packages lookup by ID (for pre-filling forms) ─────────────────

export async function getCustomerWithPackagesAction(customerId: string) {
  await requireAdmin()
  const [customerResult, packagesResult, addressesResult] = await Promise.all([
    supabaseRead
      .from('customers')
      .select('id, name, phone, township, address, branch')
      .eq('id', customerId)
      .single(),
    supabaseRead
      .from('customer_packages')
      .select('id, package_name, service_id, remaining_sessions, total_sessions, expiry_date, status')
      .eq('customer_id', customerId)
      .eq('status', 'active')
      .gte('expiry_date', new Date().toISOString().split('T')[0])
      .gt('remaining_sessions', 0),
    supabaseRead
      .from('customer_addresses')
      .select('*')
      .eq('customer_id', customerId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false }),
  ])
  if (customerResult.error || !customerResult.data) return null
  return {
    customer: customerResult.data,
    packages: packagesResult.data ?? [],
    addresses: addressesResult.data ?? [],
  }
}

// ── Admin Pricing (catalog + audit) ───────────────────────────────────────────
// NOTE: `getServicesAction` / `getAddonsAction` above are for booking forms (active-only, includes weekend_price).
// Pricing UI uses `getPricingServicesAction` / `getPricingAddonsAction` so booking flows stay unchanged.

export type AdminPricingServiceRow = {
  id: string
  name: string
  duration_hours: number
  tier: string
  base_price: number
  weekend_price: number | null
  is_active: boolean
}

export type AdminPricingAddonRow = {
  id: string
  name: string
  price: number
}

export type PricingAuditLogRow = {
  entity_type: string
  entity_name: string
  old_price: number | null
  new_price: number | null
  reason: string | null
  changed_at: string
}

export async function getPricingServicesAction(): Promise<AdminPricingServiceRow[]> {
  await requireAdmin()
  const { data, error } = await supabaseRead
    .from('services')
    .select('id, name, duration_hours, tier, base_price, weekend_price, is_active')
    .order('display_order', { ascending: true })

  if (error) throw new Error(`Failed to fetch services: ${error.message}`)
  return (data ?? []).map((row) => ({
    id: row?.id ?? '',
    name: row?.name ?? '',
    duration_hours: Number(row?.duration_hours ?? 0),
    tier: String(row?.tier ?? 'standard'),
    base_price: Number(row?.base_price ?? 0),
    weekend_price: row?.weekend_price == null ? null : Number(row.weekend_price),
    is_active: Boolean(row?.is_active),
  }))
}

export async function getPricingAddonsAction(): Promise<AdminPricingAddonRow[]> {
  await requireAdmin()
  const { data, error } = await supabaseRead
    .from('addons')
    .select('id, name, price')
    .order('display_order', { ascending: true })

  if (error) throw new Error(`Failed to fetch add-ons: ${error.message}`)
  return (data ?? []).map((row) => ({
    id: row?.id ?? '',
    name: row?.name ?? '',
    price: Number(row?.price ?? 0),
  }))
}

export async function getPricingAuditLogAction(): Promise<PricingAuditLogRow[]> {
  await requireAdmin()
  const { data, error } = await supabaseRead
    .from('pricing_audit_log')
    .select('entity_type, entity_name, old_price, new_price, reason, changed_at')
    .order('changed_at', { ascending: false })
    .limit(20)

  if (error) throw new Error(`Failed to fetch pricing audit log: ${error.message}`)
  return (data ?? []).map((row) => ({
    entity_type: String(row?.entity_type ?? ''),
    entity_name: String(row?.entity_name ?? ''),
    old_price: row?.old_price != null ? Number(row.old_price) : null,
    new_price: row?.new_price == null ? null : Number(row.new_price),
    reason: row?.reason != null ? String(row.reason) : null,
    changed_at: String(row?.changed_at ?? ''),
  }))
}

export type AdminPricingSettingRow = { key: string; label: string; value_int: number | null; value_bool: boolean | null; description: string | null }

export async function getPricingSettingsAction(): Promise<AdminPricingSettingRow[]> {
  await requireAdmin()
  const { data, error } = await supabaseRead.from('pricing_settings').select('key,label,value_int,value_bool,description').order('key')
  if (error) throw new Error(`Failed to fetch pricing settings: ${error.message}`)
  return data ?? []
}

export async function updateDynamicPriceAction(type: 'setting' | 'service_weekend', id: string, value: number | null, reason: string): Promise<{
  success: boolean; error?: string }> {
  const user = await requireAdmin()
  if (!id || reason?.trim().length < 10 || (value !== null && (!Number.isInteger(value) || value < 0 || value > 2147483647))) return { success: false, error: 'Invalid value or reason' }
  const { error } = await supabaseAdmin.rpc('update_dynamic_price', { p_type: type, p_id: id, p_value: value, p_reason: reason.trim(), p_user: user.id })
  if (error) return { success: false, error: error.message }
  revalidatePath('/admin/pricing')
  return { success: true }
}

export async function updateServicePriceAction(
  id: string,
  newPrice: number,
  reason: string
): Promise<{
  success: boolean; error?: string }> {
  await requireAdmin()
  const trimmedReason = reason?.trim() ?? ''
  if (!id) return { success: false, error: 'Service ID မရှိပါ' }
  if (!Number.isFinite(newPrice) || newPrice < 1000) {
    return { success: false, error: 'စျေးနှုန်း ၁၀၀၀ ကျပ်အထက် ဖြည့်ပါ' }
  }
  if (trimmedReason.length < 10) {
    return { success: false, error: 'အကြောင်းပြချက် အနည်းဆုံး ၁၀ လုံး ဖြည့်ပါ' }
  }

  const { data: row, error: selErr } = await supabaseAdmin
    .from('services')
    .select('id, name, base_price')
    .eq('id', id)
    .maybeSingle()

  if (selErr) return { success: false, error: selErr.message }
  if (!row?.id) return { success: false, error: 'Service မတွေ့ပါ' }

  const oldPrice = Number(row?.base_price ?? 0)
  const entityName = String(row?.name ?? '')

  const { error: updErr } = await supabaseAdmin
    .from('services')
    .update({ base_price: newPrice })
    .eq('id', id)

  if (updErr) return { success: false, error: updErr.message }

  const user = await requireAdmin()
  const changedBy = user.id

  const { error: insErr } = await supabaseAdmin.from('pricing_audit_log').insert({
    entity_type: 'service',
    entity_id: id,
    entity_name: entityName,
    old_price: oldPrice,
    new_price: newPrice,
    reason: trimmedReason,
    changed_by: changedBy,
  })

  if (insErr) {
    await supabaseAdmin.from('services').update({ base_price: oldPrice }).eq('id', id)
    return { success: false, error: insErr.message }
  }

  revalidatePath('/admin/pricing')
  revalidatePath('/admin')
  return { success: true }
}

export async function updateAddonPriceAction(
  id: string,
  newPrice: number,
  reason: string
): Promise<{
  success: boolean; error?: string }> {
  await requireAdmin()
  const trimmedReason = reason?.trim() ?? ''
  if (!id) return { success: false, error: 'Add-on ID မရှိပါ' }
  if (!Number.isFinite(newPrice) || newPrice < 1000) {
    return { success: false, error: 'စျေးနှုန်း ၁၀၀၀ ကျပ်အထက် ဖြည့်ပါ' }
  }
  if (trimmedReason.length < 10) {
    return { success: false, error: 'အကြောင်းပြချက် အနည်းဆုံး ၁၀ လုံး ဖြည့်ပါ' }
  }

  const { data: row, error: selErr } = await supabaseAdmin
    .from('addons')
    .select('id, name, price')
    .eq('id', id)
    .maybeSingle()

  if (selErr) return { success: false, error: selErr.message }
  if (!row?.id) return { success: false, error: 'Add-on မတွေ့ပါ' }

  const oldPrice = Number(row?.price ?? 0)
  const entityName = String(row?.name ?? '')

  const { error: updErr } = await supabaseAdmin
    .from('addons')
    .update({ price: newPrice })
    .eq('id', id)

  if (updErr) return { success: false, error: updErr.message }

  const user = await requireAdmin()
  const changedBy = user.id

  const { error: insErr } = await supabaseAdmin.from('pricing_audit_log').insert({
    entity_type: 'addon',
    entity_id: id,
    entity_name: entityName,
    old_price: oldPrice,
    new_price: newPrice,
    reason: trimmedReason,
    changed_by: changedBy,
  })

  if (insErr) {
    await supabaseAdmin.from('addons').update({ price: oldPrice }).eq('id', id)
    return { success: false, error: insErr.message }
  }

  revalidatePath('/admin/pricing')
  revalidatePath('/admin')
  return { success: true }
}


/**
 * Get feedback for a booking (admin view)
 */
export async function getFeedbackForBookingAction(bookingId: string) {
  await requireAdmin()
  const supabase = supabaseAdmin
  const { data, error } = await supabase
    .from('order_feedback')
    .select('*')
    .eq('booking_id', bookingId)
    .maybeSingle()
  
  if (error) return { success: false, error: error.message }
  return { success: true, data }
}

/**
 * Mark survey SMS as sent by ops (after 2-step modal confirmation)
 */
export async function markSurveySmsSentAction(bookingId: string) {
  await requireAdmin()
  const supabase = supabaseAdmin
  
  const { error } = await supabase
    .from('bookings')
    .update({ feedback_link_sent_at: new Date().toISOString() })
    .eq('id', bookingId)
  
  if (error) return { success: false, error: error.message }
  return { success: true }
}

/**
 * Ops manually submits feedback received via phone call
 */
export async function submitOpsFeedbackAction(input: {
  bookingId: string
  rating: number
  comment?: string
  customerPhone?: string
}) {
  await requireAdmin()
  const supabase = supabaseAdmin
  
  // Get worker_id from lead assignment
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, assignments:booking_assignments(is_lead, worker_id)')
    .eq('id', input.bookingId)
    .single()
  
  if (!booking) return { success: false, error: 'Booking not found' }
  
  const lead = (booking.assignments ?? []).find((a: any) => a.is_lead === true)
  if (!lead) return { success: false, error: 'No lead worker assigned' }
  
  const { error } = await supabase
    .from('order_feedback')
    .insert({
      booking_id: input.bookingId,
      worker_id: lead.worker_id,
      rating: input.rating,
      comment: input.comment ?? null,
      customer_phone: input.customerPhone ?? null,
      source: 'ops_call'
    })
  
  if (error) return { success: false, error: error.message }
  return { success: true }
}

/**
 * Get recent V3 SPEC feedback for a worker (last 10 entries)
 * Reads from order_feedback table (V3 SPEC system, NOT worker_feedback Apr 20 P0.4)
 */
export async function getRecentFeedbackByWorkerAction(workerId: string) {
  await requireAdmin()
  const supabase = supabaseAdmin
  const { data, error } = await supabase
    .from('order_feedback')
    .select('id, booking_id, rating, comment, source, submitted_at, booking:bookings(booking_number)')
    .eq('worker_id', workerId)
    .order('submitted_at', { ascending: false })
    .limit(10)

  if (error) return { success: false, error: error.message, data: [] }
  return { success: true, data: data ?? [] }
}
