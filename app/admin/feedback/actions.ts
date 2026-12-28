'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getUnifiedFeedbackRecords, type UnifiedFeedbackSource } from '@/lib/feedback-server'

export interface FeedbackRow {
  id: string
  order_number: string
  rating: number
  comment: string | null
  worker_name: string
  tags: string[]
  submitted_at: string
  customer_name: string | null
  customer_phone: string | null
  service_type: string | null
  service_tier: string | null
  service_date: string | null
  shift: string | null
  branch: string | null
  source: UnifiedFeedbackSource
  channel?: string | null
}

export async function getFeedbackList(): Promise<FeedbackRow[]> {
  await requireAdmin()
  const feedbacks = await getUnifiedFeedbackRecords()
  if (feedbacks.length === 0) return []

  const bookingIds = feedbacks
    .map((f) => f?.booking_id)
    .filter(Boolean) as string[]

  const orderNumbers = feedbacks
    .map((f) => String(f?.order_number ?? '').trim())
    .filter(Boolean)

  const { data: bookings, error: bookingsError } = await supabaseAdmin
    .from('bookings')
    .select('id, booking_number, customer_id, service_date, shift, branch, service:services(name, tier)')
    .in('id', bookingIds.length ? bookingIds : ['00000000-0000-0000-0000-000000000000'])

  const { data: numberBookings, error: numberBookingsError } = orderNumbers.length
    ? await supabaseAdmin
        .from('bookings')
        .select('id, booking_number, customer_id, service_date, shift, branch, service:services(name, tier)')
        .in('booking_number', orderNumbers)
    : { data: [] as any[] }
  const allBookings = bookingsError || numberBookingsError
    ? []
    : [...(bookings ?? []), ...(numberBookings ?? [])].filter((booking, index, list) => list.findIndex((candidate) => candidate?.id === booking?.id) === index)

  const customerIds = Array.from(
    new Set(allBookings.map((b) => b?.customer_id).filter(Boolean))
  ) as string[]

  const { data: customers, error: customersError } = customerIds.length
    ? await supabaseAdmin
        .from('customers')
        .select('id, name, phone')
        .in('id', customerIds)
    : { data: [] as Array<{ id: string; name: string | null; phone: string | null }> }

  const customerMap = new Map((customersError ? [] : customers ?? []).map((c) => [String(c?.id ?? ''), c]))
  const workerIds = Array.from(new Set(feedbacks.map((feedback) => feedback?.worker_id).filter(Boolean))) as string[]
  const { data: workers, error: workersError } = workerIds.length
    ? await supabaseAdmin.from('workers').select('id, name').in('id', workerIds)
    : { data: [] as Array<{ id: string; name: string }> }
  const workerMap = new Map((workersError ? [] : workers ?? []).map((worker) => [String(worker?.id ?? ''), worker]))
  const bookingMap = new Map(allBookings.map((b) => [String(b?.booking_number ?? ''), b]))
  const bookingIdMap = new Map(allBookings.map((b) => [String(b?.id ?? ''), b]))

  return feedbacks.map((f) => {
    const booking = f?.booking_id ? bookingIdMap.get(String(f.booking_id)) : bookingMap.get(String(f?.order_number ?? ''))
    const customer = booking?.customer_id
      ? customerMap.get(String(booking.customer_id))
      : null
    const serviceJoin = Array.isArray(booking?.service) ? booking.service[0] : booking?.service

    return {
      id: String(f?.id ?? ''),
      order_number: String(f?.order_number ?? booking?.booking_number ?? ''),
      rating: Number(f?.rating ?? 0),
      comment: f?.comment ? String(f.comment) : null,
      worker_name: String(workerMap.get(String(f?.worker_id ?? ''))?.name ?? ''),
      tags: Array.isArray(f?.tags) ? f.tags.map((tag) => String(tag)) : [],
      submitted_at: String(f?.submitted_at ?? ''),
      customer_name: customer?.name ? String(customer.name) : null,
      customer_phone: customer?.phone ? String(customer.phone) : null,
      service_type: serviceJoin?.name ? String(serviceJoin.name) : null,
      service_tier: serviceJoin?.tier ? String(serviceJoin.tier) : null,
      service_date: booking?.service_date ? String(booking.service_date) : null,
      shift: booking?.shift ? String(booking.shift) : null,
      branch: booking?.branch ? String(booking.branch) : null,
      source: f.source,
      channel: f.channel ?? null,
    }
  })
}

export async function getFeedbackStats() {
  await requireAdmin()
  const all = await getUnifiedFeedbackRecords()

  if (!all || all.length === 0) {
    return { total: 0, average: 0, thisWeek: 0, lowCount: 0 }
  }

  const total = all.length
  const average = all.reduce((sum, f) => sum + Number(f?.rating ?? 0), 0) / total

  const weekAgo = new Date()
  weekAgo.setDate(weekAgo.getDate() - 7)
  const thisWeek = all.filter((f) => new Date(String(f?.submitted_at ?? '')) >= weekAgo).length
  const lowCount = all.filter((f) => Number(f?.rating ?? 0) <= 3).length

  return { total, average, thisWeek, lowCount }
}

export async function getFeedbackByOrderNumber(orderNumber: string) {
  await requireAdmin()
  const key = orderNumber?.trim()
  if (!key) return null
  const { data, error } = await supabaseAdmin
    .from('feedback')
    .select('*')
    .eq('order_number', key)
    .maybeSingle()
  if (error) return null
  return data
}
