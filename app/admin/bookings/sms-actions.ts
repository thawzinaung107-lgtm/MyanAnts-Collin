'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { formatDateLong, shiftToLabel, tierLabel } from '@/lib/admin-formatters'
import { OPS_PHONES } from '@/lib/ops-config'
import { renderCustomerSMS, renderSurveySMS, renderWorkerSMS } from '@/lib/sms-templates'

type BookingSmsRow = {
  id: string
  booking_number: string | null
  service_date: string
  shift: 'morning' | 'noon'
  team_size: number | null
  customer:
    | {
        name: string | null
        phone: string | null
        address: string | null
      }
    | Array<{
        name: string | null
        phone: string | null
        address: string | null
      }>
    | null
  service:
    | {
        tier: string | null
        duration_hours: number | null
      }
    | Array<{
        tier: string | null
        duration_hours: number | null
      }>
    | null
  assignments:
    | Array<{
        assignment_status: string | null
        worker:
          | { name: string | null }
          | Array<{ name: string | null }>
          | null
      }>
    | null
}

export async function getBookingSMSText(
  bookingId: string,
  type: 'customer' | 'worker' | 'survey'
): Promise<{
  success: boolean; text?: string; error?: string }> {
  await requireAdmin()
  try {
    const { data: booking } = await supabaseAdmin
      .from('bookings')
      .select(`
        id, booking_number, service_date, shift, team_size,
        customer:customers(name, phone, address),
        service:services(tier, duration_hours),
        assignments:booking_assignments(
          assignment_status,
          worker:workers(name)
        )
      `)
      .eq('id', bookingId)
      .maybeSingle()

    if (!booking) return { success: false, error: 'Booking not found' }

    const { data: bookingAddons } = await supabaseAdmin
      .from('booking_addons')
      .select('addon_name, quantity')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: true })

    const row = booking as BookingSmsRow
    const customer = Array.isArray(row.customer) ? row.customer[0] : row.customer
    const service = Array.isArray(row.service) ? row.service[0] : row.service
    const activeAssignment =
      row.assignments?.find(
        (a) =>
          a?.assignment_status === 'offered' ||
          a?.assignment_status === 'accepted' ||
          a?.assignment_status === 'no_show'
      ) ?? null
    const worker = activeAssignment?.worker
      ? Array.isArray(activeAssignment.worker)
        ? activeAssignment.worker[0]
        : activeAssignment.worker
      : null

    const addonSummary = (bookingAddons ?? []).map((a) => ({
      addon_name: String(a?.addon_name ?? ''),
      quantity: Number(a?.quantity ?? 1),
    }))
    const serviceDateDisplay = `${formatDateLong(row.service_date)} — ${shiftToLabel(row.shift)}`
    const serviceTierDisplay = `${tierLabel(service?.tier ?? 'standard')} ${service?.duration_hours ?? 3}hr · ${row.team_size ?? 1} ယောက်`

    const workerSmsInput = {
      order_number: row.booking_number ?? row.id.slice(0, 8),
      service_date_display: serviceDateDisplay,
      service_tier_display: serviceTierDisplay,
      addons: addonSummary,
      customer_name: customer?.name ?? '—',
      customer_phone: customer?.phone ?? '—',
      address: customer?.address ?? '—',
    }

    const customerSmsInput = {
      order_number: row.booking_number ?? row.id.slice(0, 8),
      service_date_display: serviceDateDisplay,
      service_tier_display: serviceTierDisplay,
      addons: addonSummary,
      worker_name: worker?.name ?? '—',
      ops_contact_1: OPS_PHONES.primary,
      ops_contact_2: OPS_PHONES.secondary,
      cancel_fee_amount: 20000,
    }

    const surveySmsInput = {
      order_number: row.booking_number ?? row.id.slice(0, 8),
      worker_name: worker?.name ?? 'အကူ',
    }

    let text = ''
    if (type === 'customer') text = renderCustomerSMS(customerSmsInput)
    else if (type === 'worker') text = renderWorkerSMS(workerSmsInput)
    else text = renderSurveySMS(surveySmsInput)

    if (!text) return { success: false, error: 'Empty template output' }
    return { success: true, text }
  } catch (err) {
    console.error('SMS fetch error:', err)
    return { success: false, error: String(err) }
  }
}
