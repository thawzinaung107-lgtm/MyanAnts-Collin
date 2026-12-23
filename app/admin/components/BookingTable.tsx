'use client'

import { Fragment, useState, useMemo, useEffect, useTransition, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { MoreHorizontal } from 'lucide-react'
import type { BookingRow } from '../page'
import type { ActiveWorker } from '../actions'
import StatusBadge from './StatusBadge'
import {
  getActiveWorkersAction,
  assignWorkerDetailAction,
  cancelBookingDetailAction,
  startJobAction,
  completeJobDetailAction,
} from '../actions'
import { formatDate, formatMMK, shiftToSlot, formatDayLabel, tierLabel } from '@/lib/admin-formatters'

/** Max total service hours one worker may carry on the same calendar day (e.g. 2× 3hr OK). */
const MAX_DAILY_ASSIGN_HOURS = 12

function getAssignedWorker(booking: BookingRow) {
  return (
    booking.assignments?.find((a) => a.is_lead && a.assignment_status !== 'rejected') ??
    booking.assignments?.find((a) => a.assignment_status === 'accepted') ??
    booking.assignments?.find((a) => a.assignment_status === 'offered') ??
    null
  )?.worker ?? null
}

function getRowClass(booking: BookingRow): string {
  if (booking.status === 'cancelled') return 'bg-red-50/50'
  if (!getAssignedWorker(booking) && booking.status !== 'completed') return 'bg-amber-50/30'
  return 'hover:bg-[#f0faf4]'
}

/** Hours this worker already has on `serviceDate`, excluding one booking (the row being assigned). */
function workerUsedHoursOnDate(
  allBookings: BookingRow[],
  workerId: string,
  serviceDate: string,
  excludeBookingId: string
): number {
  let used = 0
  for (const b of allBookings) {
    if (b.service_date !== serviceDate || b.status === 'cancelled') continue
    if (b.id === excludeBookingId) continue
    const hrs = Number(b.service?.duration_hours ?? 0) || 0
    for (const a of b.assignments ?? []) {
      if (a.assignment_status === 'rejected' || !a.worker_id || a.worker_id !== workerId) continue
      used += hrs
    }
  }
  return used
}

/** Workers who would exceed MAX_DAILY_ASSIGN_HOURS if given `targetBooking`. */
function getBusyWorkerIdsForDailyHours(
  allBookings: BookingRow[],
  targetBooking: BookingRow,
  workerList: ActiveWorker[]
): Set<string> {
  const addHrs = Number(targetBooking.service?.duration_hours ?? 0) || 0
  const busy = new Set<string>()
  for (const w of workerList) {
    const used = workerUsedHoursOnDate(allBookings, w.id, targetBooking.service_date, targetBooking.id)
    if (used + addHrs > MAX_DAILY_ASSIGN_HOURS) busy.add(w.id)
  }
  return busy
}

// Worker dropdown — receives pre-fetched list from parent to avoid per-open refetch
function WorkerDropdownPopover({
  workers,
  loading,
  busyWorkerIds,
  onSelect,
}: {
  workers: ActiveWorker[]
  loading: boolean
  busyWorkerIds: Set<string>
  onSelect: (workerId: string) => void
}) {
  const [workerSearch, setWorkerSearch] = useState('')

  const sortedWorkers = useMemo(() => {
    const free = workers
      .filter((w) => !busyWorkerIds.has(w.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    const busy = workers
      .filter((w) => busyWorkerIds.has(w.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    return [...free, ...busy]
  }, [workers, busyWorkerIds])

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase()
    if (!q) return sortedWorkers
    return sortedWorkers.filter((w) => w.name.toLowerCase().includes(q))
  }, [sortedWorkers, workerSearch])

  const showWorkerSearch = workers.length >= 6

  return (
    <div className="w-52 bg-white border border-zinc-200 rounded-lg shadow-lg py-1 flex flex-col max-h-72">
      {loading ? (
        <div className="px-3 py-2 text-sm text-zinc-400">Loading…</div>
      ) : workers.length === 0 ? (
        <div className="px-3 py-2 text-sm text-zinc-400">Active worker မရှိပါ</div>
      ) : (
        <>
          {showWorkerSearch && (
            <div className="px-2 pt-2 pb-1 border-b border-zinc-100">
              <input
                type="search"
                value={workerSearch}
                onChange={(e) => setWorkerSearch(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="ဝန်ထမ်း ရှာ..."
                className="w-full px-2 py-1.5 text-xs border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          )}
          <div className="overflow-y-auto py-1 min-h-0">
            {filteredWorkers.length === 0 ? (
              <div className="px-3 py-2 text-xs text-zinc-400">မတွေ့ပါ</div>
            ) : (
              filteredWorkers.map((w) => {
                const busy = busyWorkerIds.has(w.id)
                return (
                  <button
                    key={w.id}
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelect(w.id)
                    }}
                    className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 ${
                      busy
                        ? 'pointer-events-none opacity-50 cursor-not-allowed text-zinc-500'
                        : 'hover:bg-emerald-50/80 text-emerald-900'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1.5 min-w-0 font-medium">
                      {w.name}
                      {busy && (
                        <span className="flex-shrink-0 text-[10px] text-zinc-500 font-medium">(busy)</span>
                      )}
                    </span>
                    <span
                      className={`flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        w.tier === 'vip' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-500'
                      }`}
                    >
                      {w.tier === 'vip' ? 'VIP' : 'Std'}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}

const STATUS_PILLS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
] as const

type StatusPill = (typeof STATUS_PILLS)[number]['value']
type TypeFilter = 'all' | 'prepaid' | 'onetime'

interface MenuState { id: string; top: number; right: number }
interface DropdownState { id: string; top: number; left: number }

interface Props {
  bookings: (BookingRow & { payment_confirmed_at: string | null })[]
}

export default function BookingTable({ bookings }: Props) {
  const router = useRouter()
  const [, startTransition] = useTransition()

  const [statusFilter, setStatusFilter] = useState<StatusPill>('all')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [dropdown, setDropdown] = useState<DropdownState | null>(null)
  /** Stable target booking for worker pick — avoids stale `dropdown.id` if state/render order shifts. */
  const assignTargetBookingIdRef = useRef<string | null>(null)

  // Workers fetched once per page load, not per dropdown open
  const [workers, setWorkers] = useState<ActiveWorker[]>([])
  const [workersLoading, setWorkersLoading] = useState(false)

  // Today / tomorrow strings computed once per mount
  const today = useMemo(() => new Date().toISOString().split('T')[0], [])
  const tmrw = useMemo(() => new Date(Date.now() + 86400000).toISOString().split('T')[0], [])

  // Close popovers on outside click only (same click must NOT clear menu/dropdown opened from table triggers)
  useEffect(() => {
    function handleDocumentClick(ev: MouseEvent) {
      const t = ev.target
      if (!(t instanceof Element)) return
      if (t.closest('[data-booking-popover]')) return
      if (t.closest('[data-booking-menu-trigger]')) return
      if (t.closest('[data-booking-assign-trigger]')) return
      setMenu(null)
      setDropdown(null)
      assignTargetBookingIdRef.current = null
    }
    document.addEventListener('click', handleDocumentClick)
    return () => document.removeEventListener('click', handleDocumentClick)
  }, [])

  const displayed = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter === 'pending') {
        if (b.status !== 'pending' && b.status !== 'pending_assignment') return false
      } else if (statusFilter !== 'all' && b.status !== statusFilter) {
        return false
      }
      if (typeFilter === 'prepaid' && !b.package_id) return false
      if (typeFilter === 'onetime' && b.package_id) return false
      return true
    })
  }, [bookings, statusFilter, typeFilter])

  const grouped = useMemo(
    () =>
      Object.entries(
        displayed.reduce(
          (acc, b) => {
            ;(acc[b.service_date] ??= []).push(b)
            return acc
          },
          {} as Record<string, BookingRow[]>
        )
      ).sort(([a], [b]) => a.localeCompare(b)),
    [displayed]
  )

  const menuBooking = useMemo(
    () => (menu ? (bookings.find((b) => b.id === menu.id) ?? null) : null),
    [menu, bookings]
  )

  const dropdownBooking = useMemo(
    () => (dropdown ? (bookings.find((b) => b.id === dropdown.id) ?? null) : null),
    [dropdown, bookings]
  )

  const busyWorkerIds = useMemo(() => {
    if (!dropdownBooking) return new Set<string>()
    return getBusyWorkerIdsForDailyHours(bookings, dropdownBooking, workers)
  }, [bookings, dropdownBooking, workers])

  function openMenu(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    setDropdown(null)
    assignTargetBookingIdRef.current = null
    setMenu({ id, top: rect.bottom + 4, right: window.innerWidth - rect.right })
  }

  function openDropdown(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    e.stopPropagation()
    assignTargetBookingIdRef.current = id
    const rect = e.currentTarget.getBoundingClientRect()
    setMenu(null)
    setDropdown({ id, top: rect.bottom + 4, left: rect.left })
    // Fetch workers lazily on first dropdown open
    if (workers.length === 0 && !workersLoading) {
      setWorkersLoading(true)
      getActiveWorkersAction()
        .then((w) => {
          setWorkers(w)
          setWorkersLoading(false)
        })
        .catch((err) => {
          console.error('Workers fetch failed:', err)
          setWorkersLoading(false)
        })
    }
  }

  async function handleAssignWorker(bookingId: string, workerId: string) {
    setDropdown(null)
    try {
      await assignWorkerDetailAction(bookingId, workerId)
      startTransition(() => {
        router.refresh()
      })
    } catch (err) {
      console.error('Assign failed:', err)
      const msg = err instanceof Error ? err.message : 'Assign မအောင်မြင်ပါ'
      window.alert(msg)
    }
  }

  function doCancel(bookingId: string, packageId: string | null) {
    let cancelType: 'advance' | 'urgent' | undefined
    if (packageId) {
      // Prepaid booking — ask if same-day urgent or advance cancel
      const isUrgent = window.confirm(
        'Prepaid cancel ဖြစ်ပါသည်။\n\nUrgent (ဒီနေ့) cancel ဖြစ်ပါသလား?\n\nOK = Urgent (fee ရှိ)\nCancel = Advance (fee မရှိ)'
      )
      cancelType = isUrgent ? 'urgent' : 'advance'
    } else {
      if (!window.confirm('ဒီ booking ကို cancel လုပ်မှာ သေချာပါသလား?')) return
    }
    setMenu(null)
    startTransition(async () => {
      try {
        await cancelBookingDetailAction(bookingId, cancelType)
        router.refresh()
      } catch (err) {
        console.error('Cancel failed:', err)
      }
    })
  }

  function doStartJob(bookingId: string) {
    setMenu(null)
    startTransition(async () => {
      await startJobAction(bookingId)
      router.refresh()
    })
  }

  function doMarkComplete(bookingId: string) {
    setMenu(null)
    startTransition(async () => {
      try {
        await completeJobDetailAction(bookingId)
        router.refresh()
      } catch (err) {
        console.error('Complete failed:', err)
        window.alert(err instanceof Error ? err.message : 'အလုပ်ပြီးဆုံး မအောင်မြင်ပါ')
      }
    })
  }

  return (
    <>
      {/* Fixed worker dropdown */}
      {dropdown && (
        <div
          data-booking-popover
          style={{ position: 'fixed', top: dropdown.top, left: dropdown.left, zIndex: 200 }}
          onClick={(e) => e.stopPropagation()}
        >
          <WorkerDropdownPopover
            workers={workers}
            loading={workersLoading}
            busyWorkerIds={busyWorkerIds}
            onSelect={(workerId) => {
              const bookingId = assignTargetBookingIdRef.current
              if (!bookingId) return
              assignTargetBookingIdRef.current = null
              void handleAssignWorker(bookingId, workerId)
            }}
          />
        </div>
      )}

      {/* Fixed ⋯ action menu */}
      {menu && menuBooking && (
        <div
          data-booking-popover
          style={{ position: 'fixed', top: menu.top, right: menu.right, zIndex: 200 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-xl shadow-xl border border-zinc-200 py-1 w-52"
        >
          <button
            onClick={() => { setMenu(null); router.push(`/admin/bookings/${menuBooking.id}`) }}
            className="w-full text-left px-4 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50
              flex items-center gap-2.5 transition-colors"
          >
            <svg className="w-4 h-4 text-zinc-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7
                  -1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            Detail ကြည့်မည်
          </button>

          {menuBooking.status !== 'completed' && menuBooking.status !== 'cancelled' && (
            <button
              onClick={(e) => {
                setMenu(null)
                openDropdown(e, menuBooking.id)
              }}
              className="w-full text-left px-4 py-2.5 text-sm text-blue-700 hover:bg-blue-50
                flex items-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 14a7 7 0 0 0-7 7h14a7 7 0 0 0-7-7z" />
              </svg>
              {getAssignedWorker(menuBooking) ? 'Swap worker' : 'Assign worker'}
            </button>
          )}

          {menuBooking.status === 'assigned' && (
            <button
              onClick={() => doStartJob(menuBooking.id)}
              className="w-full text-left px-4 py-2.5 text-sm text-green-700 hover:bg-green-50
                flex items-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M14.752 11.168l-3.197-2.132A1 1 0 0 0 10 9.87v4.263a1 1 0 0 0 1.555.832l3.197-2.132a1 1 0 0 0 0-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
              </svg>
              အလုပ်စတင်
            </button>
          )}

          {(menuBooking.status === 'assigned' || menuBooking.status === 'in_progress') && (
            <button
              onClick={() => doMarkComplete(menuBooking.id)}
              className="w-full text-left px-4 py-2.5 text-sm text-green-700 hover:bg-green-50
                flex items-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
              </svg>
              အလုပ်ပြီးစီး
            </button>
          )}

          {menuBooking.status !== 'completed' && menuBooking.status !== 'cancelled' && (
            <>
              <div className="my-1 border-t border-zinc-100" />
              <button
                onClick={() => doCancel(menuBooking.id, menuBooking.package_id ?? null)}
                className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50
                  flex items-center gap-2.5 transition-colors"
              >
                <svg className="w-4 h-4 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12" />
                </svg>
                Booking ပယ်ဖျက်
              </button>
            </>
          )}
        </div>
      )}

      {/* Main card */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-700 flex items-center gap-2">
              Bookings စာရင်း
              <span className="bg-zinc-100 text-zinc-600 text-xs font-medium rounded-full px-2.5 py-0.5">
                {displayed.length}
              </span>
            </h2>
            <p className="text-xs text-zinc-400">⋯ ကို နှိပ်ပြီး Action ရွေးပါ</p>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {STATUS_PILLS.map((pill) => (
              <button
                key={pill.value}
                onClick={() => setStatusFilter(pill.value)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  statusFilter === pill.value
                    ? 'bg-[#29b672] text-white'
                    : 'border border-zinc-200 text-zinc-600 hover:border-[#29b672] hover:text-[#29b672]'
                }`}
              >
                {pill.label}
              </button>
            ))}

            <div className="ml-auto flex items-center gap-1.5">
              <button
                onClick={() => setTypeFilter(typeFilter === 'prepaid' ? 'all' : 'prepaid')}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  typeFilter === 'prepaid'
                    ? 'bg-[#EEEDFE] text-[#3C3489]'
                    : 'border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                Prepaid
              </button>
              <button
                onClick={() => setTypeFilter(typeFilter === 'onetime' ? 'all' : 'onetime')}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  typeFilter === 'onetime'
                    ? 'bg-zinc-100 text-zinc-600'
                    : 'border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                1-time
              </button>
            </div>
          </div>
        </div>

        {displayed.length === 0 && (
          <div className="p-16 text-center">
            <p className="text-zinc-600 font-medium">Bookings မတွေ့ပါ</p>
            <p className="text-zinc-400 text-sm mt-1">Filter ပြောင်းကြည့်ပါ</p>
          </div>
        )}

        {displayed.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-semibold">Booking #</th>
                  <th className="text-left px-4 py-3 font-semibold">Customer</th>
                  <th className="text-left px-4 py-3 font-semibold">ဝန်ဆောင်မှု</th>
                  <th className="text-left px-4 py-3 font-semibold">ရက်စွဲ / အချိန်</th>
                  <th className="text-left px-4 py-3 font-semibold">Branch</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Payment</th>
                  <th className="text-left px-4 py-3 font-semibold">ဝန်ထမ်း</th>
                  <th className="text-right px-4 py-3 font-semibold">စျေးနှုန်း</th>
                  <th className="px-4 py-3 w-10" />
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
                        {formatDayLabel(date, today, tmrw)}
                        <span className="ml-2 font-normal text-zinc-400">
                          · {rows.length} booking{rows.length !== 1 ? 's' : ''}
                        </span>
                      </td>
                    </tr>

                    {rows.map((b) => {
                      const worker = getAssignedWorker(b)
                      const hasUrgent = (b.urgent_fee ?? 0) > 0
                      const hasHoliday = (b.holiday_fee ?? 0) > 0
                      const addr = b.customer?.address?.trim() ?? ''
                      const notesText =
                        (b.special_notes?.trim() || '').length > 0
                          ? b.special_notes!.trim()
                          : '—'

                      return (
                        <Fragment key={b.id}>
                        <tr className={`transition-colors group ${getRowClass(b)}`}>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setExpandedBookingId((id) => (id === b.id ? null : b.id))
                                }}
                                className="font-mono text-xs font-semibold text-blue-600 hover:text-blue-800
                                  underline-offset-2 hover:underline text-left"
                              >
                                {b.booking_number}
                              </button>
                              {hasUrgent && <span title="ရက်ချင်းတူ Booking" className="text-xs">⚡</span>}
                              {hasHoliday && <span title="ရုံးပိတ်ရက် Booking" className="text-xs">🎉</span>}
                            </div>
                            <div className="text-xs text-zinc-400 mt-0.5">
                              {new Date(b.created_at).toLocaleDateString('en-GB', {
                                day: 'numeric', month: 'short',
                              })}
                            </div>
                          </td>

                          <td className="px-4 py-4">
                            <div className="font-medium text-zinc-900">{b.customer?.name ?? '—'}</div>
                            <div className="text-xs text-zinc-400 mt-0.5">{b.customer?.phone ?? ''}</div>
                            {b.customer?.township && (
                              <div className="text-xs text-zinc-400">{b.customer.township}</div>
                            )}
                          </td>

                          <td className="px-4 py-4">
                            <div className="text-zinc-900 max-w-[180px] truncate">
                              {b.service?.name ?? '—'}
                            </div>
                            <div className="text-xs text-zinc-400 mt-0.5">
                              {b.service?.duration_hours}hr
                              {' · '}
                              <span className={b.service?.tier === 'vip' ? 'text-amber-600 font-medium' : ''}>
                                {tierLabel(b.service?.tier ?? 'standard')}
                              </span>
                              {b.team_size > 1 && <span className="ml-1">· {b.team_size} ယောက်</span>}
                            </div>
                            {b.package_id ? (
                              <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-medium mt-0.5 bg-[#EEEDFE] text-[#3C3489]">
                                Prepaid{' '}
                                {b.package
                                  ? `${b.package.remaining_sessions}/${b.package.total_sessions}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-medium mt-0.5 bg-zinc-100 text-zinc-500">
                                1-time
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-4 whitespace-nowrap">
                            <div className="text-zinc-900">{formatDate(b.service_date)}</div>
                            <div className="text-xs text-zinc-400 mt-0.5">
                              {shiftToSlot(b.shift, b.service?.duration_hours)}
                            </div>
                          </td>

                          <td className="px-4 py-4">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                                b.branch === 'yangon'
                                  ? 'bg-sky-50 text-sky-700 ring-sky-200'
                                  : 'bg-orange-50 text-orange-700 ring-orange-200'
                              }`}
                            >
                              {b.branch === 'yangon' ? 'Yangon' : 'Mandalay'}
                            </span>
                          </td>

                          <td className="px-4 py-4">
                            <StatusBadge status={b.status} />
                          </td>

                          <td className="px-4 py-4">
                            {b.payment_confirmed_at ? (
                              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Paid
                              </span>
                            ) : (
                              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                Unpaid
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-4">
                            {(() => {
                              return worker ? (
                                <div>
                                  <button
                                    type="button"
                                    data-booking-assign-trigger
                                    onClick={(e) => openDropdown(e, b.id)}
                                    className="text-sm text-blue-600 border-b border-dashed border-blue-300 hover:text-blue-800 text-left"
                                  >
                                    {worker.name}
                                  </button>
                                  <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1">
                                    {worker.tier === 'vip' ? (
                                      <span className="text-amber-600 font-medium">VIP</span>
                                    ) : (
                                      <span>{tierLabel(worker.tier)}</span>
                                    )}
                                    {worker.township && <span>· {worker.township}</span>}
                                  </div>
                                </div>
                              ) : b.status !== 'completed' && b.status !== 'cancelled' ? (
                                <button
                                  type="button"
                                  data-booking-assign-trigger
                                  onClick={(e) => openDropdown(e, b.id)}
                                  className="text-xs px-2.5 py-1 rounded border border-amber-300 text-amber-700 hover:bg-amber-50"
                                >
                                  Assign
                                </button>
                              ) : (
                                <span className="text-zinc-400 text-xs italic">မရွေးရသေး</span>
                              )
                            })()}
                          </td>

                          <td className="px-4 py-4 text-right whitespace-nowrap">
                            {b.package_id ? (
                              <span className="text-zinc-400">—</span>
                            ) : (
                              <span className="font-semibold text-zinc-900">
                                {formatMMK(b.total_price)}
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-4 text-center">
                            <button
                              type="button"
                              data-booking-menu-trigger
                              onClick={(e) => openMenu(e, b.id)}
                              className="p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-lg
                                transition-colors opacity-100 md:opacity-0 md:group-hover:opacity-100"
                              title="Actions"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        {expandedBookingId === b.id && (
                          <tr>
                            <td colSpan={10} className="px-5 py-0 pb-4 bg-zinc-50 border-b border-zinc-100">
                              <div
                                className="rounded-lg border border-zinc-200 bg-zinc-100/90 px-4 py-3.5 mt-1
                                  shadow-inner"
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-sm">
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Customer
                                    </p>
                                    <p className="font-medium text-zinc-900">{b.customer?.name ?? '—'}</p>
                                    <p className="text-xs text-zinc-600 mt-0.5">{b.customer?.phone ?? '—'}</p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Address
                                    </p>
                                    <p className="text-zinc-800 whitespace-pre-wrap break-words">
                                      {addr || 'Address မရှိ'}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Service
                                    </p>
                                    <p className="text-zinc-900">{b.service?.name ?? '—'}</p>
                                    <p className="text-xs text-zinc-500 mt-0.5">
                                      {b.service?.duration_hours ?? '—'}hr ·{' '}
                                      {tierLabel(b.service?.tier ?? 'standard')}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Time
                                    </p>
                                    <p className="text-zinc-800">
                                      {shiftToSlot(b.shift, b.service?.duration_hours)}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Price
                                    </p>
                                    <p className="text-zinc-900 font-medium">
                                      {b.package_id ? 'Prepaid' : formatMMK(b.total_price ?? 0)}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">
                                      Notes
                                    </p>
                                    <p className="text-zinc-700 whitespace-pre-wrap break-words">{notesText}</p>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      )
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
