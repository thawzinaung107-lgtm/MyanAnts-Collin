'use client'

/**
 * BookingViewModal — lightweight view-only modal for the dashboard booking table.
 *
 * Shows a summary of booking info (customer, service, price, worker).
 * Does NOT include action buttons (assign / cancel / complete).
 * Instead provides a link to /admin/bookings/[id] for full actions.
 *
 * Opened via the 3-dot menu in BookingTable → "Detail ကြည့်မည်"
 * Closed by: X button | backdrop click | Escape key
 */

import { useEffect, useCallback } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { BookingRow } from '../page'
import StatusBadge from './StatusBadge'
import { formatDateLong, formatMMK, shiftToLabel, tierLabel } from '@/lib/admin-formatters'

// ── Component ─────────────────────────────────────────────────────────────────

interface Props { booking: BookingRow; onClose: () => void }

export default function BookingViewModal({ booking: b, onClose }: Props) {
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

  // Best assignment to show (lead accepted > any accepted > offered > first)
  const assignment =
    b.assignments?.find((a) => a.is_lead && a.assignment_status === 'accepted') ??
    b.assignments?.find((a) => a.assignment_status === 'accepted') ??
    b.assignments?.find((a) => a.assignment_status === 'offered') ??
    b.assignments?.[0] ?? null

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm overflow-y-auto"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex min-h-full items-start justify-center px-4 py-8">
        <div
          className="relative bg-white rounded-xl shadow-2xl w-full max-w-lg"
          onClick={(e) => e.stopPropagation()}
        >
          {/* ── Header ── */}
          <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-mono text-sm font-bold text-gray-900">{b.booking_number}</h2>
                <StatusBadge status={b.status} />
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {b.branch === 'yangon' ? '🏙 Yangon' : '🏯 Mandalay'} ·{' '}
                {new Date(b.created_at).toLocaleDateString('en-GB', {
                  day: 'numeric', month: 'short', year: 'numeric',
                })}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              aria-label="ပိတ်မည်"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="px-6 py-5 space-y-5">

            {/* ── Customer ── */}
            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                Customer
              </h3>
              <div className="bg-gray-50 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#e8f5ee] flex items-center justify-center
                    text-[#29b672] font-bold text-sm flex-shrink-0">
                    {b.customer?.name?.[0]?.toUpperCase() ?? '?'}
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900">{b.customer?.name ?? '—'}</p>
                    <p className="text-sm text-gray-500">{b.customer?.phone ?? '—'}</p>
                  </div>
                </div>
                {(b.customer?.address || b.customer?.township) && (
                  <div className="flex items-start gap-2 text-sm text-gray-600">
                    <span className="text-gray-400 mt-0.5">📍</span>
                    <span>
                      {[b.customer.address, b.customer.township].filter(Boolean).join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* ── ဝန်ဆောင်မှု ── */}
            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                ဝန်ဆောင်မှု
              </h3>
              <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                <div>
                  <p className="font-semibold text-gray-900">{b.service?.name ?? '—'}</p>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {b.service?.duration_hours}hr ·{' '}
                    <span className={b.service?.tier === 'vip' ? 'text-amber-600 font-medium' : ''}>
                      {b.service?.tier === 'vip' ? '⭐ VIP' : tierLabel(b.service?.tier ?? 'standard')}
                    </span>
                    {b.team_size > 1 && <span className="ml-1">· {b.team_size} ယောက်</span>}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-xs text-gray-400">ရက်စွဲ</span>
                    <p className="font-medium text-gray-900 mt-0.5">{formatDateLong(b.service_date)}</p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-400">အချိန်</span>
                    <p className="font-medium text-gray-900 mt-0.5">{shiftToLabel(b.shift)}</p>
                  </div>
                </div>
                {b.special_notes && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                    <p className="text-xs font-medium text-amber-700 mb-1">📝 မှတ်ချက်</p>
                    <p className="text-sm text-amber-900 whitespace-pre-line">{b.special_notes}</p>
                  </div>
                )}
              </div>
            </section>

            {/* ── စျေးနှုန်း ── */}
            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                စျေးနှုန်း
              </h3>
              <div className="bg-gray-50 rounded-xl p-4">
                {b.base_price > 0 && (
                  <div className="flex justify-between items-center py-1.5 text-sm">
                    <span className="text-gray-500">ဝန်ဆောင်ခ</span>
                    <span className="text-gray-800">{formatMMK(b.base_price)}</span>
                  </div>
                )}
                {b.addons_total > 0 && (
                  <div className="flex justify-between items-center py-1.5 text-sm">
                    <span className="text-gray-500">ပစ္စည်းအပိုကြေး</span>
                    <span className="text-gray-800">{formatMMK(b.addons_total)}</span>
                  </div>
                )}
                {b.holiday_fee > 0 && (
                  <div className="flex justify-between items-center py-1.5 text-sm">
                    <span className="text-orange-600">ပိတ်ရက်/Weekend အပိုကြေး</span>
                    <span className="text-orange-700">{formatMMK(b.holiday_fee)}</span>
                  </div>
                )}
                {b.urgent_fee > 0 && (
                  <div className="flex justify-between items-center py-1.5 text-sm">
                    <span className="text-red-500">⚡ ရက်ချင်းတူ အပိုကြေး</span>
                    <span className="text-red-600">{formatMMK(b.urgent_fee)}</span>
                  </div>
                )}
                {b.discount > 0 && (
                  <div className="flex justify-between items-center py-1.5 text-sm">
                    <span className="text-green-600">လျှော့ပေး</span>
                    <span className="text-green-600">-{formatMMK(b.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2.5 mt-1 border-t border-gray-200">
                  <span className="text-sm font-bold text-gray-900">စုစုပေါင်း</span>
                  <span className="text-base font-bold text-blue-600">{formatMMK(b.total_price)}</span>
                </div>
              </div>
            </section>

            {/* ── ဝန်ထမ်း ── */}
            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                ဝန်ထမ်း
              </h3>
              {assignment?.worker ? (
                <div className="bg-gray-50 rounded-xl p-4 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-white border-2 border-gray-200
                    flex items-center justify-center text-sm font-bold text-gray-600">
                    {assignment.worker.name?.[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm">{assignment.worker.name}</p>
                    <p className="text-xs text-gray-500">
                      {assignment.worker.tier === 'vip' ? '⭐ VIP' : tierLabel(assignment.worker.tier)}
                      {assignment.worker.township ? ` · ${assignment.worker.township}` : ''}
                    </p>
                  </div>
                  {b.assignments && b.assignments.length > 1 && (
                    <span className="text-xs text-gray-400 flex-shrink-0">
                      {b.assignments.length} ယောက်
                    </span>
                  )}
                </div>
              ) : (
                <div className="bg-gray-50 rounded-xl p-4 text-center text-sm text-gray-400">
                  ဝန်ထမ်း မရွေးရသေးပါ
                </div>
              )}
            </section>

          </div>

          {/* ── Footer: close + link to detail page ── */}
          <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-xl
            flex items-center justify-between">
            <button
              onClick={onClose}
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              ပိတ်မည်
            </button>
            <Link
              href={`/admin/bookings/${b.id}`}
              className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors"
            >
              Booking Detail Page သို့
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
