'use client'

import { useState, useMemo, useTransition, useRef, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  X, AlertTriangle, Loader2, Zap,
  CalendarDays, UserCheck, Clock, Users,
} from 'lucide-react'
import type { AssignmentBookingRow, PackageWorkerRow } from './page'
import type { ActiveWorker } from '../actions'
import StatusBadge from '../components/StatusBadge'
import {
  assignWorkerDetailAction,
  markWorkerArrivedAction,
} from '../actions'
import { batchAssignAction } from './actions'
import { shiftToLabel, tierLabel, formatDateLong } from '@/lib/admin-formatters'
import type { BookingStatus } from '@/types/database'
import {
  autoAssignAll,
  buildAssignmentMap,
  type AutoAssignResult,
} from '@/lib/auto-assign'
import DateRangeNav from '@/app/admin/components/DateRangeNav'
import ConfirmDialog from '@/app/admin/components/ConfirmDialog'
import OrderDetailModal from '@/app/admin/components/OrderDetailModal'
import { getBookingSMSText } from '@/app/admin/bookings/sms-actions'

// ── Daily hour cap ─────────────────────────────────────────────────────────────

const MAX_DAILY_ASSIGN_HOURS = 12

function workerUsedHoursOnDate(
  bookings: AssignmentBookingRow[],
  workerId: string,
  serviceDate: string,
  excludeBookingId: string,
): number {
  let used = 0
  for (const b of bookings) {
    if (b.service_date !== serviceDate || b.status === 'cancelled') continue
    if (b.id === excludeBookingId) continue
    const hrs = Number(b.service?.duration_hours ?? 0) || 0
    for (const a of b.assignments) {
      if (a.assignment_status === 'rejected' || a.worker_id !== workerId) continue
      used += hrs
    }
  }
  return used
}

function getBusyWorkerIdsForDailyHours(
  bookings: AssignmentBookingRow[],
  target: AssignmentBookingRow,
  workers: ActiveWorker[],
): Set<string> {
  const addHrs = Number(target.service?.duration_hours ?? 0) || 0
  const busy = new Set<string>()
  for (const w of workers) {
    const used = workerUsedHoursOnDate(bookings, w.id, target.service_date, target.id)
    if (used + addHrs > MAX_DAILY_ASSIGN_HOURS) busy.add(w.id)
  }
  return busy
}

function isUnassignedBooking(b: AssignmentBookingRow): boolean {
  return (
    b.status !== 'completed' &&
    b.status !== 'cancelled' &&
    !b.assignments.some((a) => a.assignment_status !== 'rejected')
  )
}

// ── Worker dropdown ────────────────────────────────────────────────────────────

function WorkerDropdown({
  workers,
  busyWorkerIds,
  currentWorkerId,
  onSelect,
}: {
  workers: ActiveWorker[]
  busyWorkerIds: Set<string>
  currentWorkerId: string | null
  onSelect: (workerId: string) => void
}) {
  const [search, setSearch] = useState('')

  const sorted = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? workers.filter((w) => w.name.toLowerCase().includes(q))
      : workers
    const free = filtered
      .filter((w) => !busyWorkerIds.has(w.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    const busy = filtered
      .filter((w) => busyWorkerIds.has(w.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    return [...free, ...busy]
  }, [workers, busyWorkerIds, search])

  return (
    <div
      className="absolute left-0 top-full mt-1 z-50 bg-white border border-zinc-200
        rounded-xl shadow-xl w-64 overflow-hidden"
    >
      <div className="p-2 border-b border-zinc-100">
        <input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ရှာပါ..."
          className="w-full text-sm px-3 py-1.5 border border-zinc-200 rounded-lg
            focus:outline-none focus:ring-2 focus:ring-zinc-300"
        />
      </div>
      <ul className="max-h-56 overflow-y-auto divide-y divide-zinc-50">
        {sorted.length === 0 && (
          <li className="px-4 py-3 text-sm text-zinc-400 text-center">Worker မတွေ့ပါ</li>
        )}
        {sorted.map((w) => {
          const isBusy = busyWorkerIds.has(w.id)
          const isCurrent = w.id === currentWorkerId
          return (
            <li key={w.id}>
              <button
                onClick={() => onSelect(w.id)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 transition-colors
                  ${isBusy ? 'opacity-50' : 'hover:bg-blue-50'}`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center
                    text-xs font-bold flex-shrink-0
                    ${w.tier === 'vip' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-600'}`}
                >
                  {w.name[0]?.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium truncate ${isCurrent ? 'text-blue-600' : 'text-zinc-900'}`}>
                    {w.name}
                    {isCurrent && <span className="ml-1 text-xs text-blue-400">(current)</span>}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {w.tier === 'vip' ? '⭐ VIP' : 'Normal'}
                    {w.township ? ` · ${w.township}` : ''}
                  </p>
                </div>
                {isBusy && (
                  <span className="text-xs text-amber-600 font-medium flex-shrink-0">ပြည့်</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ── Stat card (matches StatsCards.tsx style) ───────────────────────────────────

function StatCard({
  label, value, sub, icon, accent, highlightBg,
}: {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
  accent: string
  highlightBg?: string
}) {
  return (
    <div
      className={`rounded-xl border border-l-4 ${accent} p-4 flex items-start gap-3
        ${highlightBg ?? 'bg-white border-gray-100'}`}
    >
      <div className="text-gray-400 flex-shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-400 tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</p>
        <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
      </div>
    </div>
  )
}

// ── Helper ─────────────────────────────────────────────────────────────────────

function resolveSuggestionWorkerName(
  suggestion: AutoAssignResult | null,
  workers: ActiveWorker[],
): string | null {
  if (!suggestion?.workerId) return null
  const n =
    (suggestion.workerName && String(suggestion.workerName).trim()) ||
    workers.find((w) => w.id === suggestion.workerId)?.name?.trim() ||
    ''
  return n || null
}

// ── Types ──────────────────────────────────────────────────────────────────────

// ── Main component ─────────────────────────────────────────────────────────────

export default function AssignmentsClient({
  start,
  end,
  today,
  bookings,
  workers,
  packageWorkers,
}: {
  start: string
  end: string
  today: string
  bookings: AssignmentBookingRow[]
  workers: ActiveWorker[]
  packageWorkers: PackageWorkerRow[]
}) {
  const router = useRouter()
  const [shiftFilter, setShiftFilter] = useState<'all' | 'morning' | 'noon'>('all')
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<{ type: 'error' | 'ok'; msg: string } | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [batchLoading, setBatchLoading] = useState(false)
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null)

  // ── Backward compat — all existing `date` refs stay intact ───────────────────
  const date = start
  const isSingleDay = start === end

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  // ── Derived stats ──────────────────────────────────────────────────────────

  const pendingCount = useMemo(() =>
    bookings.filter(isUnassignedBooking).length,
  [bookings])

  const assignedCount = useMemo(() =>
    bookings.filter((b) =>
      b.assignments.some((a) => a.assignment_status !== 'rejected'),
    ).length,
  [bookings])

  const freeWorkersCount = useMemo(() => {
    const busySet = new Set<string>()
    for (const b of bookings) {
      for (const a of b.assignments) {
        if (a.assignment_status !== 'rejected') busySet.add(a.worker_id)
      }
    }
    return workers.filter((w) => !busySet.has(w.id)).length
  }, [bookings, workers])

  const hasUrgentUnassigned = useMemo(() =>
    bookings.some((b) => b.urgent_fee > 0 && isUnassignedBooking(b)),
  [bookings])

  const morningCount = useMemo(() => bookings.filter((b) => b.shift === 'morning').length, [bookings])
  const noonCount = useMemo(() => bookings.filter((b) => b.shift === 'noon').length, [bookings])
  const isOverflowMorning = morningCount > workers.length
  const isOverflowNoon = noonCount > workers.length

  // Filtered + sorted (unassigned first, urgent first within unassigned)
  const filtered = useMemo(() => {
    const rows = shiftFilter === 'all' ? bookings : bookings.filter((b) => b.shift === shiftFilter)
    return [...rows].sort((a, b) => {
      const aU = isUnassignedBooking(a)
      const bU = isUnassignedBooking(b)
      if (aU && !bU) return -1
      if (!aU && bU) return 1
      if (aU && bU) {
        if (a.urgent_fee > 0 && b.urgent_fee === 0) return -1
        if (a.urgent_fee === 0 && b.urgent_fee > 0) return 1
      }
      if (a.shift !== b.shift) return a.shift === 'morning' ? -1 : 1
      return 0
    })
  }, [bookings, shiftFilter])

  const morningFiltered = useMemo(() => filtered.filter((b) => b.shift === 'morning'), [filtered])
  const noonFiltered = useMemo(() => filtered.filter((b) => b.shift === 'noon'), [filtered])

  // Multi-day grouping (Step G) — null in single-day mode
  const bookingsByDate = useMemo(() => {
    if (isSingleDay) return null
    const grouped = new Map<string, AssignmentBookingRow[]>()
    for (const b of filtered) {
      const d = b.service_date
      if (!grouped.has(d)) grouped.set(d, [])
      grouped.get(d)!.push(b)
    }
    return new Map(Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b)))
  }, [filtered, isSingleDay])

  // Auto-assign suggestions
  const suggestions = useMemo<Map<string, AutoAssignResult>>(() => {
    const unassigned = bookings.filter(isUnassignedBooking)
    if (unassigned.length === 0) return new Map()
    const assignMap = buildAssignmentMap(bookings)
    return autoAssignAll(unassigned, workers, bookings, assignMap, packageWorkers)
  }, [bookings, workers, packageWorkers])

  const assignableCount = useMemo(() => {
    let count = 0
    suggestions.forEach((r) => { if (r.workerId !== null) count++ })
    return count
  }, [suggestions])

  const selectedBooking = useMemo(
    () => (selectedBookingId ? (bookings.find((b) => b?.id === selectedBookingId) ?? null) : null),
    [selectedBookingId, bookings],
  )

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleAssign = useCallback(
    (bookingId: string, workerId: string) => {
      setOpenDropdownId(null)
      startTransition(async () => {
        try {
          await assignWorkerDetailAction(bookingId, workerId)
          router.refresh()
          setToast({ type: 'ok', msg: 'Worker assign လုပ်ပြီးပါပြီ' })
        } catch (err) {
          setToast({ type: 'error', msg: err instanceof Error ? err.message : 'ပြဿနာ ဖြစ်ပါတယ်' })
        }
      })
    },
    [router],
  )

  const handleBatchAssign = useCallback(async () => {
    const toAssign = Array.from(suggestions.entries())
      .filter(([, r]) => r.workerId !== null)
      .map(([bookingId, r]) => ({ bookingId, workerId: r.workerId! }))
    if (toAssign.length === 0) return

    setBatchLoading(true)
    try {
      const results = await batchAssignAction(toAssign)
      const succeeded = results.filter((r) => r.success).length
      const failed = results.filter((r) => !r.success).length
      setShowPreview(false)
      router.refresh()
      if (failed > 0) {
        setToast({ type: 'error', msg: `${succeeded} assign ပြီး, ${failed} ခု မအောင်မြင်ပါ` })
      } else {
        setToast({ type: 'ok', msg: `${succeeded} booking assign ပြီးပါပြီ` })
      }
    } catch (err) {
      setToast({ type: 'error', msg: err instanceof Error ? err.message : 'Batch assign မအောင်မြင်ပါ' })
    } finally {
      setBatchLoading(false)
    }
  }, [suggestions, router])

  const handleArrived = useCallback((bookingId: string) => {
    startTransition(async () => {
      try {
        const res = await markWorkerArrivedAction(bookingId)
        router.refresh()
        if (res?.isLate) {
          setToast({ type: 'error', msg: '30 min+ နောက်ကျ — Fine 2,000 ks' })
        } else {
          setToast({ type: 'ok', msg: 'Worker ရောက်ပြီ' })
        }
      } catch (err) {
        setToast({ type: 'error', msg: err instanceof Error ? err.message : 'Arrived update မအောင်မြင်ပါ' })
      }
    })
  }, [router])

  const dateSuffix = useMemo(
    () => new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    [date],
  )

  // ── Shared row renderer — used by both single-day and multi-day table ─────────
  function renderBookingRow(b: AssignmentBookingRow) {
    return (
      <BookingRow
        key={b.id}
        booking={b}
        workers={workers}
        allBookings={bookings}
        isAssigning={isPending}
        isDropdownOpen={openDropdownId === b.id}
        suggestion={suggestions.get(b.id) ?? null}
        onDropdownToggle={() => setOpenDropdownId((prev) => (prev === b.id ? null : b.id))}
        onDropdownClose={() => setOpenDropdownId(null)}
        onAssign={(workerId) => handleAssign(b.id, workerId)}
        onAcceptSuggestion={(workerId) => handleAssign(b.id, workerId)}
        onArrived={() => handleArrived(b.id)}
        onOpenDetail={() => setSelectedBookingId(b.id)}
      />
    )
  }

  // ── Date nav (mode-aware) ─────────────────────────────────────────────────

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

      {/* ── Toast ── */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-xl
            shadow-lg text-sm font-medium transition-all
            ${toast.type === 'error'
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-green-50 text-green-700 border border-green-200'
            }`}
        >
          {toast.msg}
          <button onClick={() => setToast(null)} className="text-current opacity-60 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {selectedBooking && (
        <OrderDetailModal
          booking={selectedBooking}
          onClose={() => setSelectedBookingId(null)}
          onCopyCustomerSMS={async () => {
            try {
              if (!selectedBooking?.id) return
              const result = await getBookingSMSText(selectedBooking?.id, 'customer')
              if (!result?.success || !result?.text) {
                setToast({ type: 'error', msg: result?.error ?? 'Customer SMS မရပါ' })
                return
              }
              await navigator.clipboard.writeText(result.text)
              setToast({ type: 'ok', msg: '✓ Copied' })
            } catch (err) {
              setToast({ type: 'error', msg: err instanceof Error ? err.message : 'SMS copy မအောင်မြင်ပါ' })
            }
          }}
          onCopyWorkerSMS={async () => {
            try {
              if (!selectedBooking?.id) return
              const result = await getBookingSMSText(selectedBooking?.id, 'worker')
              if (!result?.success || !result?.text) {
                setToast({ type: 'error', msg: result?.error ?? 'Worker SMS မရပါ' })
                return
              }
              await navigator.clipboard.writeText(result.text)
              setToast({ type: 'ok', msg: '✓ Copied' })
            } catch (err) {
              setToast({ type: 'error', msg: err instanceof Error ? err.message : 'SMS copy မအောင်မြင်ပါ' })
            }
          }}
        />
      )}

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Assignments</h1>
          <p className="text-sm text-zinc-500 mt-0.5">ဒီ tab က: {formatDateLong(date)}</p>
        </div>
        <div className="flex items-center gap-2">
          <DateRangeNav start={start} end={end} today={today} basePath="/admin/assignments" />
        </div>
      </div>

      {/* ── Alert banner ── */}
      {pendingCount > 0 && (
        <div
          className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium
            ${hasUrgentUnassigned
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
        >
          <AlertTriangle size={16} className="flex-shrink-0" />
          <span>
            {pendingCount} booking — worker မရှိသေး
            {hasUrgentUnassigned && <span className="ml-1 font-bold">(⚡ Urgent ပါဝင်သည်)</span>}
          </span>
        </div>
      )}

      {/* ── Stats cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          label={`ဒီနေ့ Jobs (${dateSuffix})`}
          value={bookings.length}
          sub="ယနေ့ scheduled"
          icon={<CalendarDays className="w-4 h-4" />}
          accent="border-l-blue-400"
        />
        <StatCard
          label={`Assigned (${dateSuffix})`}
          value={assignedCount}
          sub="worker ရပြီး"
          icon={<UserCheck className="w-4 h-4" />}
          accent="border-l-green-400"
        />
        <StatCard
          label={`Unassigned (${dateSuffix})`}
          value={pendingCount}
          sub="assignment လိုသည်"
          icon={<Clock className="w-4 h-4" />}
          accent={pendingCount > 0 ? 'border-l-amber-500' : 'border-l-zinc-300'}
          highlightBg={pendingCount > 0 ? 'bg-amber-50 border-amber-200' : undefined}
        />
        <StatCard
          label={`Workers Free (${dateSuffix})`}
          value={`${freeWorkersCount}/${workers.length}`}
          sub="ဒီနေ့ available"
          icon={<Users className="w-4 h-4" />}
          accent="border-l-indigo-400"
        />
      </div>

      {/* ── Auto-assign preview panel ── */}
      {showPreview && (
        <div className="bg-white border border-[#C9C6F7] rounded-xl shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 bg-[#EEEDFE] border-b border-[#C9C6F7]">
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-[#3C3489]" />
              <span className="text-sm font-semibold text-[#3C3489]">
                Auto-assign preview — {assignableCount}/{suggestions.size} bookings assignable
              </span>
            </div>
            <button
              onClick={() => setShowPreview(false)}
              className="text-[#3C3489] opacity-60 hover:opacity-100 transition-opacity"
            >
              <X size={14} />
            </button>
          </div>
          <div className="divide-y divide-gray-50 max-h-72 overflow-y-auto">
            {suggestions.size === 0 ? (
              <p className="px-5 py-4 text-sm text-zinc-400 text-center">Unassigned booking မရှိပါ</p>
            ) : (
              Array.from(suggestions.entries()).map(([bookingId, result]) => {
                const bk = bookings.find((x) => x.id === bookingId)
                return (
                  <div key={bookingId} className="flex items-center justify-between px-5 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-zinc-500 shrink-0">
                        {bk?.booking_number ?? bookingId.slice(0, 8)}
                      </span>
                      <span className="text-xs text-zinc-400 shrink-0">
                        {bk?.shift === 'morning' ? '🌅' : '☀️'}
                        {bk?.service?.tier === 'vip' ? ' VIP' : ' Normal'}
                        {bk?.service?.duration_hours ? ` ${bk.service.duration_hours}hr` : ''}
                      </span>
                      {bk?.customer?.name && (
                        <span className="text-xs text-zinc-400 truncate">{bk.customer.name}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-3">
                      {result.workerId ? (
                        <>
                          <span className="text-xs font-medium text-green-700">→ {result.workerName}</span>
                          <span className="text-xs text-zinc-400">({result.score}pts)</span>
                        </>
                      ) : (
                        <span className="text-xs text-amber-600 font-medium">⚠ Manual required</span>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
          <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-100 bg-zinc-50">
            <p className="text-xs text-zinc-500">
              {assignableCount > 0
                ? `${assignableCount} booking assign လုပ်မည်`
                : 'Assign လုပ်နိုင်သော booking မရှိပါ'}
              {suggestions.size - assignableCount > 0 && (
                <span className="text-amber-600 ml-1">
                  · {suggestions.size - assignableCount} ခု manual လိုသည်
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowPreview(false)}
                className="text-xs px-3 py-1.5 border border-zinc-300 text-zinc-600
                  rounded-lg hover:bg-zinc-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleBatchAssign}
                disabled={batchLoading || assignableCount === 0}
                className="flex items-center gap-1.5 text-xs px-4 py-1.5 bg-[#3C3489] text-white
                  rounded-lg hover:bg-[#2e2868] disabled:opacity-50 transition-colors font-medium"
              >
                {batchLoading && <Loader2 size={11} className="animate-spin" />}
                {assignableCount} booking Assign မည်
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Filter bar ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { key: 'all', label: `အားလုံး (${bookings.length})` },
              { key: 'morning', label: `🌅 မနက် (${morningCount})` },
              { key: 'noon', label: `☀️ နေ့လည် (${noonCount})` },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setShiftFilter(key)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                shiftFilter === key
                  ? 'bg-[#29b672] text-white'
                  : 'border border-zinc-200 text-zinc-600 hover:border-[#29b672] hover:text-[#29b672]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400">{filtered.length} bookings</span>
          {pendingCount > 0 && (
            <button
              onClick={() => setShowPreview((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                rounded-lg border transition-colors
                bg-[#EEEDFE] text-[#3C3489] border-[#C9C6F7] hover:bg-[#DDD9FB]"
            >
              <Zap size={12} />
              Auto-assign all ({assignableCount}/{pendingCount})
            </button>
          )}
        </div>
      </div>

      {/* ── Empty state ── */}
      {filtered.length === 0 && (
        <div className="bg-white rounded-xl border border-zinc-200 py-16 text-center">
          <p className="text-zinc-400 text-sm">ဒီနေ့အတွက် Booking မရှိပါ</p>
        </div>
      )}

      {/* ── Booking table ── */}
      {filtered.length > 0 && (
        <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-semibold">Booking #</th>
                  <th className="text-left px-4 py-3 font-semibold">Customer</th>
                  <th className="text-left px-4 py-3 font-semibold">Service</th>
                  <th className="text-left px-4 py-3 font-semibold">Date / Shift</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Worker</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {isSingleDay ? (
                  /* ── Single-day: existing shift-divider layout ── */
                  shiftFilter === 'all' ? (
                    <>
                      {morningFiltered.length > 0 && (
                        <>
                          <tr>
                            <td
                              colSpan={6}
                              className="bg-zinc-50 px-5 py-2 text-xs font-semibold text-zinc-500 border-b border-zinc-100"
                            >
                              🌅 မနက်ဆိုင်း — {shiftToLabel('morning')}
                              {isOverflowMorning && (
                                <span className="ml-2 text-orange-600 font-medium">
                                  ⚠ Worker အရေအတွက် မလုံလောက်
                                </span>
                              )}
                              <span className="ml-2 font-normal text-zinc-400">
                                · {morningFiltered.length} booking
                              </span>
                            </td>
                          </tr>
                          {morningFiltered.map(renderBookingRow)}
                        </>
                      )}
                      {noonFiltered.length > 0 && (
                        <>
                          <tr>
                            <td
                              colSpan={6}
                              className="bg-zinc-50 px-5 py-2 text-xs font-semibold text-zinc-500 border-b border-zinc-100"
                            >
                              ☀️ နေ့လည်ဆိုင်း — {shiftToLabel('noon')}
                              {isOverflowNoon && (
                                <span className="ml-2 text-orange-600 font-medium">
                                  ⚠ Worker အရေအတွက် မလုံလောက်
                                </span>
                              )}
                              <span className="ml-2 font-normal text-zinc-400">
                                · {noonFiltered.length} booking
                              </span>
                            </td>
                          </tr>
                          {noonFiltered.map(renderBookingRow)}
                        </>
                      )}
                    </>
                  ) : (
                    filtered.map(renderBookingRow)
                  )
                ) : (
                  /* ── Multi-day: date group headers ── */
                  bookingsByDate && Array.from(bookingsByDate.entries()).map(([dateKey, dateBookings]) => (
                    <>
                      <tr key={`hdr-${dateKey}`}>
                        <td
                          colSpan={6}
                          className="bg-zinc-50 px-5 py-2 text-xs font-semibold text-zinc-500 border-b border-zinc-100"
                        >
                          {formatDateLong(dateKey)}
                          <span className="ml-2 font-normal text-zinc-400">
                            · {dateBookings.length} booking{dateBookings.length !== 1 ? 's' : ''}
                          </span>
                        </td>
                      </tr>
                      {dateBookings.map(renderBookingRow)}
                    </>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Booking row ────────────────────────────────────────────────────────────────

function BookingRow({
  booking: b,
  workers,
  allBookings,
  isAssigning,
  isDropdownOpen,
  suggestion,
  onDropdownToggle,
  onDropdownClose,
  onAssign,
  onAcceptSuggestion,
  onArrived,
  onOpenDetail,
}: {
  booking: AssignmentBookingRow
  workers: ActiveWorker[]
  allBookings: AssignmentBookingRow[]
  isAssigning: boolean
  isDropdownOpen: boolean
  suggestion: AutoAssignResult | null
  onDropdownToggle: () => void
  onDropdownClose: () => void
  onAssign: (workerId: string) => void
  onAcceptSuggestion: (workerId: string) => void
  onArrived: () => void
  onOpenDetail: () => void
}) {
  const assignWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isDropdownOpen) return
    function handlePointerDown(e: MouseEvent) {
      if (assignWrapRef.current?.contains(e.target as Node)) return
      onDropdownClose()
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onDropdownClose()
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [isDropdownOpen, onDropdownClose])

  const assignment =
    b.assignments.find((a) => a.is_lead && a.assignment_status !== 'rejected') ??
    b.assignments.find((a) => a.assignment_status === 'accepted') ??
    b.assignments.find((a) => a.assignment_status === 'offered') ??
    null

  const busyWorkerIds = useMemo(
    () => getBusyWorkerIdsForDailyHours(allBookings, b, workers),
    [allBookings, b, workers],
  )

  const isUnassigned = isUnassignedBooking(b)
  const suggestedName = resolveSuggestionWorkerName(suggestion, workers)

  return (
    <tr
      className={`transition-colors ${
        isUnassigned ? 'bg-amber-50/30 hover:bg-amber-50/50' : 'hover:bg-[#f0faf4]'
      }`}
    >
      {/* Booking # */}
      <td className="px-5 py-4 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenDetail}
            className="font-mono text-xs font-semibold text-blue-600 hover:text-blue-800
              underline-offset-2 hover:underline"
          >
            {b.booking_number}
          </button>
          {b.urgent_fee > 0 && (
            <span
              title="ရက်ချင်းတူ Booking"
              className="px-1.5 py-0.5 bg-red-100 text-red-600 text-xs font-bold rounded"
            >
              ⚡
            </span>
          )}
        </div>
      </td>

      {/* Customer */}
      <td className="px-4 py-4">
        <div className="font-medium text-zinc-900">{b.customer?.name ?? '—'}</div>
        <div className="text-xs text-zinc-400 mt-0.5">{b.customer?.phone ?? ''}</div>
        {b.customer?.township && (
          <div className="text-xs text-zinc-400">{b.customer.township}</div>
        )}
      </td>

      {/* Service */}
      <td className="px-4 py-4">
        <div className="text-zinc-900 max-w-[160px] truncate">{b.service?.name ?? '—'}</div>
        <div className="text-xs text-zinc-400 mt-0.5">
          {b.service?.duration_hours}hr
          {' · '}
          <span className={b.service?.tier === 'vip' ? 'text-amber-600 font-medium' : ''}>
            {tierLabel(b.service?.tier ?? 'standard')}
          </span>
          {b.team_size > 1 && <span className="ml-1">· {b.team_size} ယောက်</span>}
        </div>
      </td>

      {/* Date / Shift */}
      <td className="px-4 py-4 whitespace-nowrap">
        <div className="text-zinc-900">
          {b.shift === 'morning' ? '🌅 မနက်ဆိုင်း' : '☀️ နေ့လည်ဆိုင်း'}
        </div>
        <div className="text-xs text-zinc-400 mt-0.5">{shiftToLabel(b.shift)}</div>
      </td>

      {/* Status */}
      <td className="px-4 py-4">
        <StatusBadge status={b.status as BookingStatus} />
      </td>

      {/* Worker — always wrap in ref div for dropdown */}
      <td className="px-4 py-4">
        <div ref={assignWrapRef} className="relative">
          {assignment?.worker ? (
            // Has assigned worker
            <>
              <div className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center
                    text-xs font-bold flex-shrink-0
                    ${assignment.worker.tier === 'vip' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-600'}`}
                >
                  {assignment.worker.name[0]?.toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-900">{assignment.worker.name}</p>
                  <p className="text-xs text-zinc-400">
                    {assignment.worker.phone ? `${assignment.worker.phone} · ` : ''}
                    {assignment.assignment_status === 'accepted'
                      ? '✓ accepted'
                      : assignment.assignment_status === 'offered'
                        ? '⏳ offered'
                        : assignment.assignment_status}
                  </p>
                </div>
              </div>
              {b.status === 'assigned' && (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onArrived}
                    className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                  >
                    Worker ရောက်ပြီ
                  </button>
                  <button
                    type="button"
                    onClick={onDropdownToggle}
                    className="text-xs px-2 py-0.5 rounded-full border border-zinc-200 text-zinc-600 hover:bg-zinc-50 transition-colors"
                  >
                    ပြန်ခန့်မယ်
                  </button>
                </div>
              )}
              {/* Swap dropdown (opened via ⋯ menu Swap worker) */}
              {isDropdownOpen && (
                <WorkerDropdown
                  workers={workers}
                  busyWorkerIds={busyWorkerIds}
                  currentWorkerId={assignment.worker_id}
                  onSelect={onAssign}
                />
              )}
            </>
          ) : isUnassigned ? (
            // Unassigned — suggestion badge or assign button
            <>
              {suggestion && suggestedName ? (
                <div className="space-y-1">
                  <div className="text-xs text-[#3C3489] font-medium">
                    Suggest: {suggestedName}{' '}
                    <span className="text-zinc-500 font-normal">({suggestion.score}pts)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAcceptSuggestion(suggestion.workerId!)}
                      disabled={isAssigning}
                      className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800
                        hover:bg-green-200 disabled:opacity-50 transition-colors font-medium"
                    >
                      ✓ Accept
                    </button>
                    <button
                      type="button"
                      onClick={onDropdownToggle}
                      disabled={isAssigning}
                      className="text-xs px-2 py-0.5 rounded-full border border-zinc-200 text-zinc-500
                        hover:bg-zinc-50 disabled:opacity-50 transition-colors"
                    >
                      Override
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onDropdownToggle}
                  disabled={isAssigning}
                  className="text-xs px-2.5 py-1 rounded border border-amber-300 text-amber-700
                    hover:bg-amber-50 disabled:opacity-50 transition-colors font-medium"
                >
                  Worker ခန့်အပ်မယ်
                </button>
              )}
              {isDropdownOpen && (
                <WorkerDropdown
                  workers={workers}
                  busyWorkerIds={busyWorkerIds}
                  currentWorkerId={null}
                  onSelect={onAssign}
                />
              )}
            </>
          ) : (
            <span className="text-zinc-400 text-xs italic">—</span>
          )}
        </div>
      </td>

    </tr>
  )
}
