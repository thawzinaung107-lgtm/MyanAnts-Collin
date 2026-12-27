import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseRead } from '@/lib/supabase'
import { withSlipPreviews, type SlipPreview } from '@/lib/payment-slips'
import type { Booking, Customer, Service } from '@/types/database'

export type QueueBooking = Pick<Booking,
  'id' | 'booking_number' | 'service_date' | 'shift' | 'total_price' | 'created_at' |
  'payment_channel' | 'payment_ref'
> & SlipPreview & {
  telegram_payment_method?: string | null
  customer: Pick<Customer, 'name' | 'phone'> | null
  service: Pick<Service, 'name' | 'duration_hours'> | null
  requests: { source_channel: string | null; source: string }[]
}

export async function getPaymentQueue() {
  await requireAdmin()
  type Stored = QueueBooking & { payment_slip_path?: string | null }
  const rows: Stored[] = []
  let includeSlips = true
  // Page past the Supabase response limit so the header covers the entire queue.
  const batchSize = 500
  while (true) {
    const { data, error, count } = await supabaseRead
      .from('bookings')
      .select(`
        id, booking_number, service_date, shift, total_price, created_at,
        payment_channel, payment_ref,
        ${includeSlips ? 'telegram_payment_method, payment_slip_path,' : ''}
        customer:customers(name, phone),
        service:services(name, duration_hours),
        requests:service_requests(source_channel, source)
      `, { count: 'exact' })
      .eq('payment_status', 'pending_verification')
      // Match confirmPaymentAction: manual bookings can already have a receipt timestamp.
      .is('payment_confirmed_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .order('created_at', { referencedTable: 'requests', ascending: true })
      .limit(1, { referencedTable: 'requests' })
      .range(rows.length, rows.length + batchSize - 1)
      .returns<Stored[]>()
    // Keep the existing queue available while the DEV migration awaits review.
    if (includeSlips && error?.code === '42703' && /telegram_payment_method|payment_slip_path/.test(error.message)) {
      includeSlips = false
      continue
    }
    if (error) throw new Error(`Payment Queue ဖွင့်မရပါ: ${error?.message}`)
    if (!data?.length) break
    rows.push(...data)
    if (count !== null ? rows.length >= count : data.length < batchSize) break
  }
  return {
    rows: await withSlipPreviews(rows),
    totalAmount: rows.reduce((sum, row) => sum + Number(row?.total_price ?? 0), 0),
  }
}
