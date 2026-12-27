'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { dateFilterRange, isNeedsActionBooking, type BookingDateFilter } from './date-filters'

export interface BookingRow {
  id: string
  booking_number: string
  status: string
  service_type: string | null
  service_tier: string | null
  duration_hours: number | null
  service_date: string | null
  shift: string | null
  branch: string | null
  payment_status: string | null
  payment_confirmed_at: string | null
  total_price: number | null
  created_at: string
  customer_name: string | null
  customer_phone: string | null
  location: string
  worker_name: string | null
  has_worker: boolean
  needs_action: boolean
}

type BookingJoinRow = {
  id: string
  booking_number: string
  status: string | null
  service_date: string | null
  shift: string | null
  branch: string | null
  payment_status: string | null
  payment_confirmed_at: string | null
  total_price: number | null
  created_at: string | null
  customer_id: string | null
  requests?: Array<{ address?: string; township?: string; bus_stop?: string }>
  service:
    | {
        name: string | null
        tier: string | null
        duration_hours: number | null
      }
    | Array<{
        name: string | null
        tier: string | null
        duration_hours: number | null
      }>
    | null
  assignments:
    | Array<{
        assignment_status?: string | null
        is_lead?: boolean | null
        worker?: { name?: string | null } | null
      }>
    | null
}

function getWorkerName(assignments: BookingJoinRow['assignments']): string | null {
  const rows = assignments ?? []
  const lead =
    rows.find((a) => a?.is_lead && a?.worker?.name) ??
    rows.find((a) => ['accepted', 'offered', 'completed'].includes(a?.assignment_status ?? '') && a?.worker?.name) ??
    rows.find((a) => a?.worker?.name) ??
    null
  return lead?.worker?.name ?? null
}

export async function getBookingsList(options: {
  search?: string
  status?: string
  dateFilter?: BookingDateFilter
  needsAction?: boolean
  unpaid?: boolean
  page?: number
  pageSize?: number
} = {}): Promise<{
  rows: BookingRow[]; total: number; needsActionCount: number }> {
  await requireAdmin()
  const {
    search,
    status = 'all',
    dateFilter = 'all',
    needsAction = false,
    unpaid = false,
    page = 1,
    pageSize = 20,
  } = options

  let query = supabaseAdmin
    .from('bookings')
    .select(
      `
      id, booking_number, status, service_date, shift, branch, payment_status, payment_confirmed_at,
      total_price, created_at, customer_id,
      requests:service_requests(address:collected_fields_json->>address,township:collected_fields_json->>township,bus_stop:collected_fields_json->>bus_stop),
      service:services(name, tier, duration_hours),
      assignments:booking_assignments(
        assignment_status, is_lead,
        worker:workers(name)
      )
    `
    )
    .order('service_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(500)

  const dateRange = dateFilterRange(dateFilter)
  if (dateRange) query = query.gte('service_date', dateRange.start).lte('service_date', dateRange.end)

  if (status !== 'all') {
    if (status === 'pending') {
      query = query.in('status', ['pending', 'pending_assignment'])
    } else {
      query = query.eq('status', status)
    }
  }

  if (unpaid) {
    query = query.not('payment_status', 'in', '(paid,refunded)')
  }

  const { data: bookings, error } = await query
  if (error) throw new Error(error.message)
  if (!bookings) return { rows: [], total: 0, needsActionCount: 0 }

  const customerIds = Array.from(
    new Set((bookings as BookingJoinRow[]).map((b) => b?.customer_id).filter(Boolean))
  ) as string[]

  const { data: customers, error: customerError } = customerIds.length
    ? await supabaseAdmin
        .from('customers')
        .select('id, name, phone, address, township')
        .in('id', customerIds)
    : { data: [], error: null }
  if (customerError) throw new Error(customerError.message)

  const customerMap = new Map((customers ?? []).map((c) => [c?.id, c]))

  let rows: BookingRow[] = (bookings as BookingJoinRow[]).map((b) => {
    const service = Array.isArray(b?.service) ? b.service[0] : b?.service
    const customer = b?.customer_id ? customerMap.get(b.customer_id) : null
    const snapshot = b?.requests?.find(r => r?.address)
    return {
      location: [snapshot?.address ?? customer?.address, snapshot?.township ?? customer?.township, snapshot?.bus_stop].filter(Boolean).join('၊ '),
      id: String(b?.id ?? ''),
      booking_number: String(b?.booking_number ?? ''),
      status: String(b?.status ?? ''),
      service_type: service?.name ?? null,
      service_tier: service?.tier ?? null,
      duration_hours: service?.duration_hours ?? null,
      service_date: b?.service_date ?? null,
      shift: b?.shift ?? null,
      branch: b?.branch ?? null,
      payment_status: b?.payment_status ?? null,
      payment_confirmed_at: b?.payment_confirmed_at ?? null,
      total_price: b?.total_price ?? null,
      created_at: String(b?.created_at ?? ''),
      customer_name: customer?.name ?? null,
      customer_phone: customer?.phone ?? null,
      worker_name: getWorkerName(b?.assignments ?? []),
      has_worker: (b?.assignments ?? []).some((assignment) =>
        ['offered', 'accepted', 'completed'].includes(assignment?.assignment_status ?? '')
      ),
      needs_action: false,
    }
  })

  rows = rows.map((row) => ({
    ...row,
    needs_action: isNeedsActionBooking(row),
  }))

  if (search?.trim()) {
    const q = search.trim().toLowerCase()
    rows = rows.filter((r) =>
      [
        r.booking_number,
        r.customer_name ?? '',
        r.customer_phone ?? '',
        r.worker_name ?? '',
        r.location,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }

  const needsActionCount = rows.filter((row) => row.needs_action).length
  if (needsAction) rows = rows.filter((row) => row.needs_action)
  rows.sort((a, b) => {
    if (a.needs_action !== b.needs_action) return a.needs_action ? -1 : 1
    return (b.service_date ?? '').localeCompare(a.service_date ?? '') ||
      b.created_at.localeCompare(a.created_at)
  })

  const total = rows.length
  const startIdx = (Math.max(1, page) - 1) * pageSize
  const pagedRows = rows.slice(startIdx, startIdx + pageSize)
  return { rows: pagedRows, total, needsActionCount }
}

/** Exclusive upper bound for calendar-month filters (same YYYY-MM-01 style as month start). */
function firstDayOfNextCalendarMonth(from: Date): string {
  const y = from.getFullYear()
  const m = from.getMonth()
  const next = new Date(y, m + 1, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`
}

type BookingOverviewRow = {
  status: string | null
  payment_status: string | null
  total_price: number | null
  service_date: string | null
}

export async function getBookingsOverview() {
  await requireAdmin()
  const now = new Date()
  const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  const monthEndExclusiveStr = firstDayOfNextCalendarMonth(now)

  const { data: all, error } = await supabaseAdmin
    .from('bookings')
    .select('status, payment_status, total_price, service_date')

  if (error) throw new Error(error.message)
  const rows = (all ?? []) as BookingOverviewRow[]

  const counts: Record<string, number> = { all: rows.length }
  for (const row of rows) {
    const key = row?.status ?? 'unknown'
    counts[key] = (counts[key] ?? 0) + 1
  }
  counts.pending = (counts.pending ?? 0) + (counts.pending_assignment ?? 0)

  const revenueMonth = rows
    .filter((row) => row?.status === 'completed' && row?.service_date !== null && row.service_date >= monthStartStr && row.service_date < monthEndExclusiveStr)
    .reduce((sum, row) => sum + Number(row?.total_price ?? 0), 0)
  const unpaidCount = rows.filter(
    (row) => row?.status !== 'cancelled' && row?.payment_status !== 'paid' && row?.payment_status !== 'refunded'
  ).length

  return {
    stats: {
      total: rows.length,
      thisMonth: rows.filter((row) => row?.service_date && row.service_date >= monthStartStr).length,
      revenueMonth,
      unpaidCount,
    },
    statusCounts: counts,
  }
}
