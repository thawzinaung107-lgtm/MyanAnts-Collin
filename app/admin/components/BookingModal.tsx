'use client'

import { useEffect, useCallback, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { BookingRow } from '../page'
import type { BookingStatus } from '@/types/database'
import StatusBadge from './StatusBadge'
import AssignWorkerPanel from './AssignWorkerPanel'
import CancelDialog from './CancelDialog'
import { formatDateLong, formatMMK } from '@/lib/admin-formatters'

// ── Helpers ───────────────────────────────────────────────────────────────────

const SHIFT_LABELS = {
  morning: '9:00 AM – 12:00 PM',
  noon: '2:00 PM – 5:00 PM',
} as const

function formatDateTime(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

// ── Timeline builder ──────────────────────────────────────────────────────────

interface TimelineEvent {
  key: string; icon: string; title: string; description: string
  timestamp: string | null; status: 'done' | 'active' | 'pending'
  iconBg: string
}

function buildTimeline(b: BookingRow): TimelineEvent[] {
  const a = b.assignments?.[0] ?? null
  const cur = b.status
  const ORDER: BookingStatus[] = ['pending', 'pending_assignment', 'assigned', 'in_progress', 'completed']
  const cancelled = cur === 'cancelled'
  const idx = ORDER.indexOf(cur)

  const ev: TimelineEvent[] = [
    {
      key: 'created', icon: '📋', title: 'Booking Created',
      description: `Booking ${b.booking_number} placed`,
      timestamp: formatDateTime(b.created_at), status: 'done', iconBg: 'bg-gray-100',
    },
    {
      key: 'pending_assignment', icon: '⏳', title: 'Awaiting Worker',
      description: 'Booking confirmed, worker not yet assigned',
      timestamp: idx >= 1 ? formatDateTime(b.created_at) : null,
      status: cancelled ? 'pending' : idx > 1 ? 'done' : idx === 1 ? 'active' : 'pending',
      iconBg: 'bg-amber-100',
    },
    {
      key: 'offered', icon: '📨', title: 'Worker Offered (Viber)',
      description: a?.worker ? `Offer sent to ${a.worker.name}` : 'Offer sent to worker',
      timestamp: formatDateTime(a?.offered_at ?? null),
      status: cancelled ? 'pending' : a?.offered_at ? 'done' : 'pending',
      iconBg: 'bg-sky-100',
    },
    {
      key: 'assigned', icon: '✅', title: 'Worker Accepted',
      description: a?.worker ? `${a.worker.name} confirmed the job` : 'Worker confirmed',
      timestamp: formatDateTime(a?.responded_at ?? null),
      status: cancelled ? 'pending'
        : a?.assignment_status === 'accepted' ? 'done'
        : a?.assignment_status === 'rejected' ? 'active'
        : 'pending',
      iconBg: a?.assignment_status === 'rejected' ? 'bg-red-100' : 'bg-blue-100',
    },
    {
      key: 'details_sent', icon: '📍', title: 'Details Released (5:30 PM)',
      description: 'Full address & phone sent to worker — Stage 3',
      timestamp: formatDateTime(a?.details_sent_at ?? null),
      status: cancelled ? 'pending' : a?.details_sent_at ? 'done' : 'pending',
      iconBg: 'bg-indigo-100',
    },
    {
      key: 'in_progress', icon: '🧹', title: 'In Progress',
      description: 'Worker is on site',
      timestamp: null,
      status: cancelled ? 'pending'
        : cur === 'in_progress' ? 'active'
        : idx > ORDER.indexOf('in_progress') ? 'done'
        : 'pending',
      iconBg: 'bg-violet-100',
    },
  ]

  if (cancelled) {
    ev.push({
      key: 'cancelled', icon: '❌', title: 'Cancelled',
      description: b.cancelled_by ? `Cancelled by ${b.cancelled_by}` : 'Booking cancelled',
      timestamp: formatDateTime(b.cancelled_at), status: 'active', iconBg: 'bg-red-100',
    })
  } else {
    ev.push({
      key: 'completed', icon: '⭐', title: 'Completed',
      description: 'Job finished successfully', timestamp: null,
      status: cur === 'completed' ? 'active' : 'pending', iconBg: 'bg-green-100',
    })
  }
  return ev
}

// ── Price row ─────────────────────────────────────────────────────────────────

function PriceRow({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  if (value === 0 && !highlight) return null
  return (
    <div className={`flex items-center justify-between py-1.5 ${highlight ? 'border-t border-gray-200 mt-1 pt-2.5' : ''}`}>
      <span className={`text-sm ${highlight ? 'font-bold text-gray-900' : 'text-gray-500'}`}>{label}</span>
      <span className={`text-sm tabular-nums ${highlight ? 'font-bold text-gray-900' : 'text-gray-700'}`}>
        {value < 0 ? '-' : ''}{formatMMK(Math.abs(value))}
      </span>
    </div>
  )
}

// ── Mark-complete inline confirm ──────────────────────────────────────────────

function MarkCompleteButton({ bookingId, onDone }: { bookingId: string; onDone: () => void }) {
  const router = useRouter()
  const [stage, setStage] = useState<'idle' | 'confirm'>('idle')

  function handleConfirm() {
    onDone()
    router.push(`/admin/bookings/${bookingId}`)
  }

  if (stage === 'idle') {
    return (
      <button
        onClick={() => setStage('confirm')}
        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-green-500 hover:bg-green-600 text-white transition-colors"
      >
        Complete & Rate
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
      <span className="text-xs text-green-800">Job ပြီးဆုံးသည်ကို အတည်ပြုပါ</span>
      <button
        onClick={handleConfirm}
        className="px-2.5 py-1 text-xs font-bold bg-green-600 text-white rounded-lg disabled:opacity-50"
      >
        ဟုတ်ပြီ
      </button>
      <button
        onClick={() => setStage('idle')}
        className="px-2.5 py-1 text-xs text-green-700 hover:text-green-900"
      >
        မဟုတ်
      </button>
    </div>
  )
}

// ── Main Modal ────────────────────────────────────────────────────────────────

type PanelMode = 'idle' | 'assign' | 'cancel'

interface Props { booking: BookingRow; onClose: () => void }

export default function BookingModal({ booking: b, onClose }: Props) {
  const [panelMode, setPanelMode] = useState<PanelMode>('idle')

  const handleKey = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    document.addEventListener('keydown', handleKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
    }
  }, [handleKey])

  const timeline = buildTimeline(b)
  const canAssign = ['pending_assignment', 'assigned'].includes(b.status)
  const canCancel = !['completed', 'cancelled'].includes(b.status)
  const canComplete = b.status === 'in_progress'
  const isCancelled = b.status === 'cancelled'
  const isCompleted = b.status === 'completed'

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative h-full w-full max-w-2xl bg-white shadow-2xl overflow-y-auto
          animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-mono text-sm font-bold text-gray-900">{b.booking_number}</h2>
              <StatusBadge status={b.status} size="md" />
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              {b.branch === 'yangon' ? '🏙 Yangon' : '🏯 Mandalay'} · Created{' '}
              {new Date(b.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">

          {/* ── Action bar ──────────────────────────────────────────────── */}
          {!isCancelled && !isCompleted && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-gray-500 font-medium">Actions:</span>

              {canAssign && panelMode !== 'assign' && panelMode !== 'cancel' && (
                <button
                  onClick={() => setPanelMode('assign')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg
                    bg-sky-500 hover:bg-sky-600 text-white transition-colors"
                >
                  👷 ဝန်ထမ်း ရွေးချယ်မည်
                </button>
              )}

              {canComplete && panelMode === 'idle' && (
                <MarkCompleteButton bookingId={b.id} onDone={onClose} />
              )}

              {canCancel && panelMode !== 'cancel' && panelMode !== 'assign' && (
                <button
                  onClick={() => setPanelMode('cancel')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg
                    bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                >
                  ✕ ဖျက်မည်
                </button>
              )}
            </div>
          )}

          {/* ── Assign Worker Panel ─────────────────────────────────────── */}
          {panelMode === 'assign' && (
            <AssignWorkerPanel
              booking={b}
              onDone={() => { setPanelMode('idle'); onClose() }}
            />
          )}

          {/* ── Cancel Dialog ───────────────────────────────────────────── */}
          {panelMode === 'cancel' && (
            <CancelDialog
              booking={b}
              onDone={() => { setPanelMode('idle'); onClose() }}
            />
          )}

          {/* ── Service Details ─────────────────────────────────────────── */}
          <section>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
              Service Details
            </h3>
            <div className="bg-gray-50 rounded-xl p-4 space-y-3">
              <div>
                <p className="font-semibold text-gray-900">{b.service?.name ?? '—'}</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  {b.service?.duration_hours}hr ·{' '}
                  <span className={b.service?.tier === 'vip' ? 'text-amber-600 font-medium' : ''}>
                    {b.service?.tier === 'vip' ? '⭐ VIP (Gold Standard)' : 'Standard'}
                  </span>
                  {b.team_size > 1 && (
                    <span className="ml-1.5 bg-indigo-100 text-indigo-700 text-xs px-1.5 py-0.5 rounded font-medium">
                      👥 {b.team_size}-person team
                    </span>
                  )}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-gray-400 text-xs">Date</span>
                  <p className="text-gray-900 font-medium mt-0.5">{formatDateLong(b.service_date)}</p>
                </div>
                <div>
                  <span className="text-gray-400 text-xs">Shift</span>
                  <p className="text-gray-900 font-medium mt-0.5">{SHIFT_LABELS[b.shift]}</p>
                </div>
              </div>
              {b.special_notes && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <p className="text-xs font-medium text-amber-700 mb-1">📝 Special Notes</p>
                  <p className="text-sm text-amber-900">{b.special_notes}</p>
                </div>
              )}
            </div>
          </section>

          {/* ── Price Breakdown ─────────────────────────────────────────── */}
          <section>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
              Price Breakdown
            </h3>
            <div className="bg-gray-50 rounded-xl p-4">
              <PriceRow label="Base Price" value={b.base_price} />
              <PriceRow label="Add-ons" value={b.addons_total} />
              <PriceRow label="⚡ Urgent Fee" value={b.urgent_fee} />
              <PriceRow label="🎉 Holiday Fee" value={b.holiday_fee} />
              <PriceRow label="Discount" value={-b.discount} />
              <PriceRow label="Total" value={b.total_price} highlight />
              {(b.cancellation_fee ?? 0) > 0 && (
                <div className="mt-2 pt-2 border-t border-red-200">
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-sm text-red-600 font-medium">⚠️ Cancellation Fee</span>
                    <span className="text-sm font-bold text-red-700 tabular-nums">
                      {formatMMK(b.cancellation_fee)}
                    </span>
                  </div>
                </div>
              )}
              <div className="mt-3 pt-3 border-t border-gray-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">Payment</span>
                  <span className="text-xs font-medium text-gray-700 bg-gray-200 rounded px-2 py-0.5">
                    {b.payment_method}
                  </span>
                </div>
                {b.package_id && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-400">Package</span>
                    <span className="text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded px-2 py-0.5">
                      📦 Package Booking
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── Customer ────────────────────────────────────────────────── */}
          <section>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Customer</h3>
            <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#e8f5ee] flex items-center justify-center text-[#29b672] font-bold text-sm flex-shrink-0">
                  {b.customer?.name?.[0]?.toUpperCase() ?? '?'}
                </div>
                <div>
                  <p className="font-semibold text-gray-900">{b.customer?.name ?? '—'}</p>
                  <p className="text-sm text-gray-500">{b.customer?.phone ?? '—'}</p>
                </div>
              </div>
              {b.customer?.township && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <span className="text-gray-400">📍</span>
                  <span>{b.customer.address ? `${b.customer.address}, ` : ''}{b.customer.township}</span>
                </div>
              )}
              {b.customer?.notes && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
                  <p className="text-xs text-yellow-700">{b.customer.notes}</p>
                </div>
              )}
            </div>
          </section>

          {/* ── Worker Assignments ───────────────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                Worker Assignment
                {b.assignments && b.assignments.length > 0 && (
                  <span className="ml-2 bg-gray-200 text-gray-600 rounded-full px-2 py-0.5 text-xs">
                    {b.assignments.length}
                  </span>
                )}
              </h3>
              {canAssign && panelMode === 'idle' && (
                <button
                  onClick={() => setPanelMode('assign')}
                  className="text-xs text-sky-600 hover:text-sky-800 font-medium flex items-center gap-1"
                >
                  + ဝန်ထမ်း ထပ်ထည့်မည်
                </button>
              )}
            </div>

            {b.assignments && b.assignments.length > 0 ? (
              <div className="space-y-2">
                {b.assignments.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl p-4 border ${
                      a.assignment_status === 'accepted' ? 'bg-blue-50 border-blue-200'
                      : a.assignment_status === 'rejected' ? 'bg-red-50 border-red-200'
                      : a.assignment_status === 'no_show' ? 'bg-orange-50 border-orange-200'
                      : a.assignment_status === 'completed' ? 'bg-green-50 border-green-200'
                      : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-white border-2 border-gray-200
                          flex items-center justify-center text-sm font-bold text-gray-600">
                          {a.worker?.name?.[0]?.toUpperCase() ?? '?'}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-gray-900 text-sm">{a.worker?.name ?? 'Unknown'}</p>
                            {a.is_lead && (
                              <span className="text-xs bg-indigo-100 text-indigo-700 rounded px-1.5 py-0.5 font-medium">Lead</span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500">
                            {a.worker?.tier === 'vip' ? '⭐ Gold' : 'Standard'}
                            {a.worker?.township ? ` · ${a.worker.township}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full ${
                        a.assignment_status === 'accepted' ? 'bg-blue-200 text-blue-800'
                        : a.assignment_status === 'rejected' ? 'bg-red-200 text-red-800'
                        : a.assignment_status === 'no_show' ? 'bg-orange-200 text-orange-800'
                        : a.assignment_status === 'completed' ? 'bg-green-200 text-green-800'
                        : 'bg-gray-200 text-gray-700'
                      }`}>
                        {a.assignment_status}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-gray-500">
                      {a.offered_at && <div><span className="text-gray-400 block">Offered</span>{formatDateTime(a.offered_at)}</div>}
                      {a.responded_at && <div><span className="text-gray-400 block">Responded</span>{formatDateTime(a.responded_at)}</div>}
                      {a.details_sent_at && <div><span className="text-gray-400 block">Details sent</span>{formatDateTime(a.details_sent_at)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-xl p-4 text-center">
                <p className="text-gray-400 text-sm">ဝန်ထမ်း မရွေးရသေးပါ</p>
                <p className="text-gray-400 text-xs mt-0.5">Assignment: 12:00 PM – 3:00 PM</p>
              </div>
            )}
          </section>

          {/* ── Timeline ────────────────────────────────────────────────── */}
          <section>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">
              Booking Timeline
            </h3>
            <ol className="relative">
              {timeline.map((event, idx) => {
                const isLast = idx === timeline.length - 1
                return (
                  <li key={event.key} className="relative flex gap-4 pb-6 last:pb-0">
                    {!isLast && (
                      <div className={`absolute left-[18px] top-9 bottom-0 w-px ${
                        event.status === 'done' ? 'bg-gray-300' : 'bg-gray-200'
                      }`} />
                    )}
                    <div className={`relative z-10 flex-shrink-0 w-9 h-9 rounded-full flex items-center
                      justify-center text-base ring-4 ring-white ${event.iconBg} ${
                        event.status === 'pending' ? 'opacity-40' : ''
                      }`}>
                      {event.icon}
                    </div>
                    <div className={`flex-1 min-w-0 ${event.status === 'pending' ? 'opacity-40' : ''}`}>
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-sm font-semibold ${event.status === 'active' ? 'text-gray-900' : 'text-gray-700'}`}>
                          {event.title}
                          {event.status === 'active' && (
                            <span className="ml-2 inline-block w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                          )}
                        </p>
                        {event.timestamp && event.timestamp !== '—' && (
                          <span className="text-xs text-gray-400 flex-shrink-0">{event.timestamp}</span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">{event.description}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <div className="h-4" />
        </div>
      </div>
    </div>
  )
}
