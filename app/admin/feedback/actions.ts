'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'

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
}

export async function getFeedbackList(): Promise<FeedbackRow[]> {
  await requireAdmin()
  const { data: feedbacks, error } = await supabaseAdmin
    .from('feedback')
    .select('id, order_number, rating, comment, worker_name, tags, submitted_at')
    .order('submitted_at', { ascending: false })

  if (error || !feedbacks || feedbacks.length === 0) return []

  const orderNumbers = feedbacks
    .map((f) => String(f?.order_number ?? '').trim())
    .filter(Boolean)

  const { data: bookings } = await supabaseAdmin
    .from('bookings')
    .select('booking_number, customer_id, service_date, shift, branch, service:services(name, tier)')
    .in('booking_number', orderNumbers)

  const customerIds = Array.from(
    new Set((bookings ?? []).map((b) => b?.customer_id).filter(Boolean))
  ) as string[]

  const { data: customers } = customerIds.length
    ? await supabaseAdmin
        .from('customers')
        .select('id, name, phone')
        .in('id', customerIds)
    : { data: [] as Array<{ id: string; name: string | null; phone: string | null }> }

  const customerMap = new Map((customers ?? []).map((c) => [String(c?.id ?? ''), c]))
  const bookingMap = new Map((bookings ?? []).map((b) => [String(b?.booking_number ?? ''), b]))

  return feedbacks.map((f) => {
    const booking = bookingMap.get(String(f?.order_number ?? ''))
    const customer = booking?.customer_id
      ? customerMap.get(String(booking.customer_id))
      : null
    const serviceJoin = Array.isArray(booking?.service) ? booking.service[0] : booking?.service

    return {
      id: String(f?.id ?? ''),
      order_number: String(f?.order_number ?? ''),
      rating: Number(f?.rating ?? 0),
      comment: f?.comment ? String(f.comment) : null,
      worker_name: String(f?.worker_name ?? ''),
      tags: Array.isArray(f?.tags) ? f.tags.map((tag) => String(tag)) : [],
      submitted_at: String(f?.submitted_at ?? ''),
      customer_name: customer?.name ? String(customer.name) : null,
      customer_phone: customer?.phone ? String(customer.phone) : null,
      service_type: serviceJoin?.name ? String(serviceJoin.name) : null,
      service_tier: serviceJoin?.tier ? String(serviceJoin.tier) : null,
      service_date: booking?.service_date ? String(booking.service_date) : null,
      shift: booking?.shift ? String(booking.shift) : null,
      branch: booking?.branch ? String(booking.branch) : null,
    }
  })
}

export async function getFeedbackStats() {
  await requireAdmin()
  const { data: all } = await supabaseAdmin
    .from('feedback')
    .select('rating, submitted_at')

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
  const { data } = await supabaseAdmin
    .from('feedback')
    .select('*')
    .eq('order_number', key)
    .maybeSingle()
  return data
}
