'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Copy, Eye, MoreVertical, Play, X, Loader2 } from 'lucide-react'
import { formatDate, formatMMK, tierLabel } from '@/lib/admin-formatters'
import type { BookingRow } from './actions'
import { getBookingSMSText } from './sms-actions'
import AssignWorkerModal from '@/app/admin/components/AssignWorkerModal'
import {
  cancelBookingDetailAction,
  completeJobDetailAction,
  startJobAction,
} from '@/app/admin/actions'
import { addDays, type BookingDateFilter } from './date-filters'

const PAGE_SIZE = 20

function shiftPill(shift: string | null, durationHours: number | null) {
  if (shift === 'morning') {
    return { label: 'Morning', className: 'bg-[#fef3c7] text-[#92400e]' }
  }
  if (shift === 'noon') {
    return { label: 'Afternoon', className: 'bg-[#dbeafe] text-[#1e40af]' }
  }
  if (durationHours === 8) {
    return { label: 'Full day', className: 'bg-[#ede9fe] text-[#5b21b6]' }
  }
  return { label: '—', className: 'bg-zinc-100 text-zinc-500' }
}

function branchPill(branch: string | null) {
  if (branch === 'yangon') return 'bg-white text-sky-700 border border-sky-300'
  if (branch === 'mandalay') return 'bg-white text-amber-700 border border-amber-300'
  return 'bg-white text-zinc-500 border border-zinc-300'
}

function statusPill(status: string) {
  if (status === 'pending' || status === 'pending_assignment') {
    return { label: 'Pending', className: 'bg-amber-50 text-amber-700 border border-amber-200' }
  }
  if (status === 'assigned') {
    return { label: 'Assigned', className: 'bg-blue-50 text-blue-700 border border-blue-200' }
  }
  if (status === 'in_progress') {
    return { label: 'In Progress', className: 'bg-violet-50 text-violet-700 border border-violet-200' }
  }
  if (status === 'completed') {
    return { label: 'Completed', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200' }
  }
  if (status === 'cancelled') {
    return { label: 'Cancelled', className: 'bg-zinc-100 text-zinc-600 border border-zinc-200' }
  }
  return { label: status, className: 'bg-zinc-100 text-zinc-600 border border-zinc-200' }
}

function paymentPill(paymentStatus: string | null) {
  if (paymentStatus === 'paid' || paymentStatus === 'confirmed') {
    return { label: 'Paid', className: 'bg-white text-emerald-700 border border-emerald-300' }
  }
  if (paymentStatus === 'refunded') {
    return { label: 'Refunded', className: 'bg-red-100 text-red-700 border border-red-200' }
  }
  return { label: 'Unpaid', className: 'bg-white text-red-700 border border-red-300' }
}

function dateLabel(date: string) {
  const dt = new Date(`${date}T00:00:00`)
  return dt.toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatRevenueMMK(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })}K ကျပ်`
  }
  return formatMMK(value)
}

export function BookingsClient({
  initialRows,
  total,
  stats,
  statusCounts,
  initialSearch,
  initialStatus,
  initialPage,
  initialUnpaid,
  initialDateFilter,
  initialNeedsAction,
  needsActionCount,
}: {
  initialRows: BookingRow[]
  total: number
  stats: { total: number; thisMonth: number; revenueMonth: number; unpaidCount: number }
  statusCounts: Record<string, number>
  initialSearch: string
  initialStatus: string
  initialPage: number
  initialUnpaid: boolean
  initialDateFilter: BookingDateFilter
  initialNeedsAction: boolean
  needsActionCount: number
}) {
  const router = useRouter()
  const [search, setSearch] = useState(initialSearch)
  const [status, setStatus] = useState(initialStatus)
  const [unpaid, setUnpaid] = useState(initialUnpaid)
  const [page] = useState(initialPage)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [assignModalRow, setAssignModalRow] = useState<{
    id: string
    service_tier: string
    service_date: string
    shift: string
    branch: string
    payment_confirmed: boolean
  } | null>(null)
  const [cancelRow, setCancelRow] = useState<BookingRow | null>(null)
  const [cancelReason, setCancelReason] = useState<'customer_cancelled' | 'no_worker_available' | 'other'>('customer_cancelled')
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [dateFilter, setDateFilter] = useState<BookingDateFilter>(initialDateFilter)
  const [needsAction, setNeedsAction] = useState(initialNeedsAction)

  const today = useMemo(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yangon' }).format(new Date()), [])
  const yesterday = useMemo(() => addDays(today, -1), [today])

  const grouped = useMemo(
    () =>
      Object.entries(
        initialRows.reduce((acc, row) => {
          const key = row.service_date ?? 'Unknown'
          ;(acc[key] ??= []).push(row)
          return acc
        }, {} as Record<string, BookingRow[]>)
      ).sort(([a], [b]) => (a < b ? 1 : -1)),
    [initialRows]
  )

  function pushUrl(next: {
    search?: string
    status?: string
    unpaid?: boolean
    page?: number
    dateFilter?: BookingDateFilter
    needsAction?: boolean
  }) {
    const params = new URLSearchParams()
    const searchValue = next.search ?? search
    const statusValue = next.status ?? status
    const pageValue = next.page ?? page
    const unpaidValue = next.unpaid ?? unpaid
    const dateValue = next.dateFilter ?? dateFilter
    const needsActionValue = next.needsAction ?? needsAction

    if (searchValue.trim()) params.set('search', searchValue.trim())
    if (statusValue && statusValue !== 'all') params.set('status', statusValue)
    if (pageValue > 1) params.set('page', String(pageValue))
    if (unpaidValue) params.set('unpaid', '1')
    if (dateValue !== 'all') params.set('date', dateValue)
    if (needsActionValue) params.set('needs_action', '1')
    router.push(`/admin/bookings${params.toString() ? `?${params.toString()}` : ''}`)
  }

  function onStatusClick(nextStatus: string) {
    setStatus(nextStatus)
    pushUrl({ status: nextStatus, page: 1 })
  }

  function onUnpaidToggle() {
    const next = !unpaid
    setUnpaid(next)
    pushUrl({ unpaid: next, page: 1 })
  }

  function onDateFilterClick(next: BookingDateFilter) {
    setDateFilter(next)
    setNeedsAction(false)
    pushUrl({ dateFilter: next, needsAction: false, page: 1 })
  }

  function onNeedsActionClick() {
    const next = !needsAction
    setNeedsAction(next)
    setDateFilter('all')
    pushUrl({ needsAction: next, dateFilter: 'all', page: 1 })
  }

  async function transition(bookingId: string, action: 'start' | 'complete') {
    setActionLoading(bookingId + action)
    try {
      if (action === 'start') await startJobAction(bookingId)
      else await completeJobDetailAction(bookingId)
      router.refresh()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Status ပြောင်းမအောင်မြင်ပါ')
    } finally {
      setActionLoading(null)
    }
  }

  async function cancelSelected() {
    if (!cancelRow) return
    setActionLoading(cancelRow.id)
    try {
      const result = await cancelBookingDetailAction(cancelRow.id, undefined, cancelReason)
      if (!result.ok) throw new Error(result.message)
      setCancelRow(null)
      router.refresh()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Booking ပယ်ဖျက်မအောင်မြင်ပါ')
    } finally {
      setActionLoading(null)
    }
  }

  function onSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    pushUrl({ search, page: 1 })
  }

  async function handleCopySMS(
    bookingId: string,
    type: 'customer' | 'worker' | 'survey'
  ) {
    setOpenMenuId(null)
    const result = await getBookingSMSText(bookingId, type)
    if (result.success && result.text) {
      await navigator.clipboard.writeText(result.text)
      setToast('SMS ကူးယူပြီး ✓')
    } else {
      setToast(`Error: ${result.error || 'Unknown'}`)
    }
    setTimeout(() => setToast(null), 2500)
  }

  useEffect(() => {
    if (!openMenuId) return
    const handler = () => setOpenMenuId(null)
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [openMenuId])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const showingCount = initialRows.length

  const pendingCount = (statusCounts.pending ?? 0) || (statusCounts.pending_assignment ?? 0)
  const pills = [
    { key: 'all', label: 'All', count: statusCounts.all ?? 0 },
    { key: 'pending', label: 'Pending', count: pendingCount },
    { key: 'assigned', label: 'Assigned', count: statusCounts.assigned ?? 0 },
    { key: 'in_progress', label: 'In Progress', count: statusCounts.in_progress ?? 0 },
    { key: 'completed', label: 'Completed', count: statusCounts.completed ?? 0 },
    { key: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled ?? 0 },
  ]
  const datePills = [
    { key: 'today' as const, label: 'ဒီနေ့' },
    { key: 'tomorrow' as const, label: 'မနက်ဖြန်' },
    { key: 'this_week' as const, label: 'ဒီအပတ်' },
  ]

  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-zinc-100 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-sm font-semibold text-zinc-700 flex items-center gap-2">
            Bookings စာရင်း
            <span className="bg-zinc-100 text-zinc-600 text-xs font-medium rounded-full px-2.5 py-0.5">
              {total}
            </span>
          </h1>
          <Link
            href="/admin/new-booking"
            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#29b672] text-white text-sm font-medium hover:bg-[#25a966]"
          >
            + Booking အသစ်
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-blue-500">
            <p className="text-xs text-zinc-500">Total Bookings</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.total}</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-green-500">
            <p className="text-xs text-zinc-500">This Month</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.thisMonth}</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-amber-500">
            <p className="text-xs text-zinc-500">Revenue (Month)</p>
            <p className="text-lg font-semibold text-zinc-900">{formatRevenueMMK(stats.revenueMonth)}</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-red-500">
            <p className="text-xs text-zinc-500">Unpaid</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.unpaidCount}</p>
          </div>
        </div>

        <form onSubmit={onSearchSubmit}>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Customer / Worker အမည် · Booking # · ဖုန်း ရှာ..."
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400"
          />
        </form>

        <div className="flex items-center gap-1.5 flex-wrap">
          {datePills.map((pill) => (
            <button
              key={pill.key}
              onClick={() => onDateFilterClick(dateFilter === pill.key ? 'all' : pill.key)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                dateFilter === pill.key
                  ? 'bg-sky-600 text-white'
                  : 'border border-sky-200 text-sky-700 hover:bg-sky-50'
              }`}
              type="button"
            >
              {pill.label}
            </button>
          ))}
          <button
            onClick={onNeedsActionClick}
            type="button"
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors border ${
              needsAction
                ? 'border-orange-300 bg-orange-100 text-orange-800'
                : 'border-orange-200 text-orange-700 hover:bg-orange-50'
            }`}
          >
            Needs Action ({needsActionCount})
          </button>
          <span className="w-px h-5 bg-zinc-200 mx-1" />
          {pills.map((pill) => (
            <button
              key={pill.key}
              onClick={() => onStatusClick(pill.key)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                status === pill.key
                  ? 'bg-[#29b672] text-white'
                  : 'border border-zinc-200 text-zinc-600 hover:border-[#29b672] hover:text-[#29b672]'
              }`}
              type="button"
            >
              {pill.label} ({pill.count})
            </button>
          ))}

          <div className="ml-auto">
            <button
              onClick={onUnpaidToggle}
              type="button"
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors border ${
                unpaid
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              Unpaid
            </button>
          </div>
        </div>
      </div>

      {initialRows.length === 0 ? (
        <div className="p-16 text-center">
          <p className="text-zinc-600 font-medium">Bookings မတွေ့ပါ</p>
          <p className="text-zinc-400 text-sm mt-1">Filter / Search ပြောင်းကြည့်ပါ</p>
        </div>
      ) : (
        <>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase tracking-wide">
                <th className="text-left px-5 py-3 font-semibold">Booking #</th>
                <th className="text-left px-4 py-3 font-semibold">Customer</th>
                <th className="text-left px-4 py-3 font-semibold">ဝန်ဆောင်မှု</th>
                <th className="text-left px-4 py-3 font-semibold">ရက်စွဲ / အဆိုင်း</th>
                <th className="text-left px-4 py-3 font-semibold">Branch</th>
                <th className="text-left px-4 py-3 font-semibold">Status</th>
                <th className="text-left px-4 py-3 font-semibold">Pay</th>
                <th className="text-left px-4 py-3 font-semibold">Worker</th>
                <th className="text-right px-4 py-3 font-semibold">Price</th>
                <th className="text-left px-2 py-3 font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {grouped.map(([date, rows]) => (
                <Fragment key={date}>
                  <tr>
                    <td
                      colSpan={10}
                      className="bg-zinc-50 px-5 py-2 text-xs font-semibold text-zinc-500 border-b border-zinc-100"
                    >
                      {date === 'Unknown'
                        ? 'Unknown'
                        : date === today
                          ? 'Today'
                          : date === yesterday
                            ? 'Yesterday'
                            : dateLabel(date)}
                      <span className="ml-2 font-normal text-zinc-400">· {rows.length} bookings</span>
                    </td>
                  </tr>
                  {rows.map((row) => {
                    const shift = shiftPill(row.shift, row.duration_hours)
                    const statusMeta = statusPill(row.status)
                    const payMeta = paymentPill(row.payment_status)
                    return (
                      <tr
                        key={row.id}
                        onClick={() => router.push(`/admin/bookings/${row.id}`)}
                        className="hover:bg-[#f0faf4] cursor-pointer"
                      >
                        <td className="px-5 py-4">
                          <div className="font-mono text-xs font-semibold text-blue-600">
                            {row.booking_number}
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {row.service_date ? formatDate(row.service_date) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-medium text-zinc-900">{row.customer_name ?? '—'}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">{row.customer_phone ?? '—'}</div>
                          {row.location && <div className="mt-1 max-w-64 whitespace-normal break-words text-xs text-zinc-500">{row.location}</div>}
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-zinc-900">{row.service_type ?? '—'}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {row.service_tier ? tierLabel(row.service_tier) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-zinc-900">
                            {row.service_date ? formatDate(row.service_date) : '—'}
                          </div>
                          <span
                            className={`inline-flex items-center mt-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${shift.className}`}
                          >
                            {shift.label}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${branchPill(row.branch)}`}
                          >
                            {row.branch === 'yangon'
                              ? 'Yangon'
                              : row.branch === 'mandalay'
                                ? 'Mandalay'
                                : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${payMeta.className}`}
                          >
                            {payMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                            {row.needs_action && (
                              <span className="mb-1 inline-flex rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
                                Needs Action
                              </span>
                            )}
                            {row.worker_name ? (
                            <span className="text-zinc-900">{row.worker_name}</span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setAssignModalRow({
                                  id: row?.id ?? '',
                                  service_tier: row?.service_tier ?? '',
                                  service_date: row?.service_date ?? '',
                                  shift: row?.shift ?? '',
                                  branch: row?.branch ?? '',
                                  payment_confirmed: row.payment_status === 'confirmed' || row.payment_status === 'paid' || !!row.payment_confirmed_at,
                                })
                              }}
                              className="text-xs px-2.5 py-1 rounded border border-amber-300 text-amber-700 hover:bg-amber-50"
                            >
                              Assign
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right">
                          {row.status === 'cancelled' ? (
                            <div className="text-right">
                              <div className="text-gray-400 line-through text-sm">
                                {(row.total_price || 0).toLocaleString()} ကျပ်
                              </div>
                              <div className="text-xs text-red-600 mt-0.5">Refunded</div>
                            </div>
                          ) : (
                            <div className="text-right">
                              <div className="font-medium text-sm">
                                {(row.total_price || 0).toLocaleString()}
                              </div>
                              <div className="text-xs text-gray-400">ကျပ်</div>
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-4 relative w-10" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenuId(openMenuId === row.id ? null : row.id)
                            }}
                            className="p-1.5 hover:bg-gray-100 rounded-md"
                            type="button"
                          >
                            <MoreVertical className="size-4 text-gray-400" />
                          </button>

                          {openMenuId === row.id && (
                            <div
                              className="absolute right-0 mr-2 top-10 bg-white border border-gray-200 rounded-lg shadow-xl z-20 min-w-[220px] py-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {row.worker_name ? (
                                <button
                                  onClick={() => void handleCopySMS(row.id, 'customer')}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                                  type="button"
                                >
                                  <Copy className="size-3.5" />
                                  Customer SMS ကူးယူ
                                </button>
                              ) : (
                                <div className="w-full text-left px-3 py-2 text-sm text-gray-300 cursor-not-allowed flex items-center gap-2">
                                  <Copy className="size-3.5" />
                                  Customer SMS <span className="text-[11px]">(ဝန်ထမ်း ချိန်းပြီးမှ)</span>
                                </div>
                              )}

                              {row.status === 'assigned' && (
                                <button
                                  onClick={() => void transition(row.id, 'start')}
                                  disabled={actionLoading === row.id + 'start'}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-green-50 flex items-center gap-2 text-green-700 disabled:opacity-50"
                                  type="button"
                                >
                                  {actionLoading === row.id + 'start' ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                                  အလုပ်စတင်
                                </button>
                              )}
                              {row.status === 'in_progress' && (
                                <button
                                  onClick={() => void transition(row.id, 'complete')}
                                  disabled={actionLoading === row.id + 'complete'}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-emerald-50 flex items-center gap-2 text-emerald-700 disabled:opacity-50"
                                  type="button"
                                >
                                  {actionLoading === row.id + 'complete' ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                                  အလုပ်ပြီးစီး
                                </button>
                              )}
                              {row.status !== 'completed' && row.status !== 'cancelled' && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    setCancelReason('customer_cancelled')
                                    setCancelRow(row)
                                  }}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-red-50 flex items-center gap-2 text-red-700"
                                  type="button"
                                >
                                  <X className="size-3.5" />
                                  Booking ပယ်ဖျက်
                                </button>
                              )}

                              {row.worker_name ? (
                                <button
                                  onClick={() => void handleCopySMS(row.id, 'worker')}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                                  type="button"
                                >
                                  <Copy className="size-3.5" />
                                  Worker SMS ကူးယူ
                                </button>
                              ) : (
                                <div className="w-full text-left px-3 py-2 text-sm text-gray-300 cursor-not-allowed flex items-center gap-2">
                                  <Copy className="size-3.5" />
                                  Worker SMS <span className="text-[11px]">(ဝန်ထမ်း မ ချိန်းသေး)</span>
                                </div>
                              )}

                              {row.status === 'completed' ? (
                                <button
                                  onClick={() => void handleCopySMS(row.id, 'survey')}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                                  type="button"
                                >
                                  <Copy className="size-3.5" />
                                  Survey SMS ကူးယူ
                                </button>
                              ) : (
                                <div className="w-full text-left px-3 py-2 text-sm text-gray-300 cursor-not-allowed flex items-center gap-2">
                                  <Copy className="size-3.5" />
                                  Survey SMS <span className="text-[11px]">(Complete ပြီးမှ)</span>
                                </div>
                              )}

                              <div className="border-t border-gray-100 my-1" />

                              <button
                                onClick={() => {
                                  window.location.href = `/admin/bookings/${row.id}`
                                }}
                                className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                                type="button"
                              >
                                <Eye className="size-3.5" />
                                Detail View
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div className="md:hidden divide-y divide-zinc-100">
          {initialRows.map((row) => {
            const shift = shiftPill(row.shift, row.duration_hours)
            const statusMeta = statusPill(row.status)
            const payMeta = paymentPill(row.payment_status)
            return (
              <article key={row.id} className="p-4 space-y-3">
                <button type="button" className="w-full text-left" onClick={() => router.push(`/admin/bookings/${row.id}`)}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-600">{row.booking_number}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusMeta.className}`}>{statusMeta.label}</span>
                  </div>
                  <p className="mt-1 font-medium text-zinc-900">{row.customer_name ?? '—'}</p>
                  <p className="text-xs text-zinc-500">{row.customer_phone ?? '—'}</p>
                  {row.location && <p className="mt-1 text-xs text-zinc-500 break-words">{row.location}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 ${shift.className}`}>{row.service_date ? formatDate(row.service_date) : '—'} · {shift.label}</span>
                    <span className={`rounded-full px-2 py-0.5 ${payMeta.className}`}>{payMeta.label}</span>
                    {row.needs_action && <span className="rounded-full bg-orange-100 px-2 py-0.5 font-semibold text-orange-800">Needs Action</span>}
                  </div>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  {row.worker_name ? (
                    <span className="text-sm text-zinc-700">👷 {row.worker_name}</span>
                  ) : (
                    <button type="button" className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-700 disabled:opacity-50"
                      disabled={!row.payment_confirmed_at && row.payment_status !== 'confirmed' && row.payment_status !== 'paid'}
                      onClick={() => setAssignModalRow({
                        id: row.id,
                        service_tier: row.service_tier ?? '',
                        service_date: row.service_date ?? '',
                        shift: row.shift ?? '',
                        branch: row.branch ?? '',
                        payment_confirmed: !!row.payment_confirmed_at || row.payment_status === 'confirmed' || row.payment_status === 'paid',
                      })}>
                      Assign worker
                    </button>
                  )}
                  {row.status === 'assigned' && (
                    <button type="button" className="rounded-lg border border-green-300 px-3 py-1.5 text-xs text-green-700" onClick={() => void transition(row.id, 'start')}>အလုပ်စတင်</button>
                  )}
                  {row.status === 'in_progress' && (
                    <button type="button" className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs text-emerald-700" onClick={() => void transition(row.id, 'complete')}>အလုပ်ပြီးစီး</button>
                  )}
                  {row.status !== 'completed' && row.status !== 'cancelled' && (
                    <button type="button" className="ml-auto rounded-lg border border-red-300 px-3 py-1.5 text-xs text-red-700" onClick={() => setCancelRow(row)}>ပယ်ဖျက်</button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
        </>
      )}

      <div className="px-5 py-3 border-t border-zinc-100 flex items-center justify-between">
        <p className="text-xs text-zinc-500">
          Showing {showingCount} of {total}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => pushUrl({ page: page - 1 })}
            className="px-3 py-1.5 rounded border border-zinc-200 text-sm text-zinc-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-50"
          >
            Prev
          </button>
          <span className="text-xs text-zinc-500">
            Page {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => pushUrl({ page: page + 1 })}
            className="px-3 py-1.5 rounded border border-zinc-200 text-sm text-zinc-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-50"
          >
            Next
          </button>
        </div>
      </div>
      {toast && (
        <div className="fixed bottom-6 right-6 bg-gray-900 text-white px-4 py-2.5 rounded-lg shadow-xl z-50 text-sm font-medium animate-fade-in">
          {toast}
        </div>
      )}
      {assignModalRow && (
        <AssignWorkerModal
          bookingId={assignModalRow.id}
          serviceTier={assignModalRow.service_tier}
          serviceDate={assignModalRow.service_date}
          shift={assignModalRow.shift}
          branch={assignModalRow.branch}
          paymentConfirmed={assignModalRow.payment_confirmed}
          onClose={() => setAssignModalRow(null)}
          onDone={() => {
            setAssignModalRow(null)
            router.refresh()
          }}
        />
      )}
      {cancelRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl space-y-4" role="dialog" aria-modal="true">
            <div>
              <h2 className="font-semibold text-zinc-900">Booking ပယ်ဖျက်မည်</h2>
              <p className="mt-1 text-xs text-zinc-500">{cancelRow.booking_number} · အကြောင်းပြချက် ရွေးပါ</p>
            </div>
            <div className="space-y-2">
              {([
                ['customer_cancelled', 'Customer cancelled'],
                ['no_worker_available', 'No worker available'],
                ['other', 'Other'],
              ] as const).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm">
                  <input type="radio" name="booking-cancel-reason" checked={cancelReason === value} onChange={() => setCancelReason(value)} />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setCancelRow(null)}>မလုပ်တော့ပါ</button>
              <button type="button" className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={actionLoading === cancelRow.id} onClick={() => void cancelSelected()}>
                {actionLoading === cancelRow.id ? 'ဖျက်နေသည်…' : 'ပယ်ဖျက်မည်'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
