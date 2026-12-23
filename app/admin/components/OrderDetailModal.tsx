'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { AssignmentBookingRow } from '@/app/admin/assignments/page'
import { formatDateLong, formatMMK, shiftToLabel, tierLabel } from '@/lib/admin-formatters'
import type { BookingStatus } from '@/types/database'
import StatusBadge from './StatusBadge'

interface Props {
  booking: AssignmentBookingRow
  onClose: () => void
  onCopyCustomerSMS: () => Promise<void>
  onCopyWorkerSMS: () => Promise<void>
  onReassign?: () => void
  onCancelBooking?: () => void
}

export default function OrderDetailModal({
  booking,
  onClose,
  onCopyCustomerSMS,
  onCopyWorkerSMS,
}: Props) {
  const [copying, setCopying] = useState<'customer' | 'worker' | null>(null)

  const onEsc = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    document.addEventListener('keydown', onEsc)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onEsc)
      document.body.style.overflow = ''
    }
  }, [onEsc])

  const assignment =
    booking?.assignments?.find((a) => a?.is_lead && a?.assignment_status !== 'rejected') ??
    booking?.assignments?.find((a) => a?.assignment_status === 'accepted') ??
    booking?.assignments?.find((a) => a?.assignment_status === 'offered') ??
    null
  const worker = assignment?.worker ?? null
  const paymentLabel =
    booking?.payment_status === 'paid' || booking?.payment_status === 'confirmed'
      ? 'Paid'
      : booking?.payment_status === 'refunded'
        ? 'Refunded'
        : 'Unpaid'
  const branchLabel = booking?.branch === 'mandalay' ? 'Mandalay' : 'Yangon'

  async function copy(type: 'customer' | 'worker') {
    setCopying(type)
    try {
      if (type === 'customer') await onCopyCustomerSMS()
      else await onCopyWorkerSMS()
    } finally {
      setCopying(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex min-h-full items-start justify-center px-4 py-8">
        <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-sm font-bold text-gray-900">{booking?.booking_number ?? '—'}</h2>
                <StatusBadge status={booking?.status as BookingStatus} />
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              aria-label="ပိတ်မည်"
            >
              <span className="text-lg leading-none">×</span>
            </button>
          </div>

          <div className="px-6 py-5 space-y-5">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                {booking?.service?.name ?? '—'} · {booking?.service?.duration_hours ?? 0}hr · {booking?.package_id ? 'Package' : '1-time'}
              </p>
              <p className="text-sm text-gray-600 mt-1">
                {formatDateLong(booking?.service_date)} · {shiftToLabel(booking?.shift)}
              </p>
              <p className="text-sm text-gray-600 mt-1">
                {booking?.customer?.township ?? '—'} · {branchLabel}
              </p>
            </div>

            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Customer</h3>
              <p className="text-sm text-gray-900">{booking?.customer?.name ?? '—'} · {booking?.customer?.phone ?? '—'}</p>
            </section>

            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Worker</h3>
              <p className="text-sm text-gray-900">
                {worker?.name ?? '—'}{worker?.phone ? ` · ${worker.phone}` : ''}
              </p>
            </section>

            <section>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Price</h3>
              <p className="text-sm text-gray-900">
                {formatMMK(booking?.total_price ?? 0)} · {paymentLabel}
              </p>
              <p className="text-xs text-gray-500 mt-1">{tierLabel(booking?.service?.tier ?? 'standard')}</p>
            </section>
          </div>

          <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copy('customer')}
                disabled={copying !== null}
                className="text-sm px-3 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-60"
              >
                {copying === 'customer' ? 'Copying…' : 'Customer SMS Copy'}
              </button>
              <button
                type="button"
                onClick={() => void copy('worker')}
                disabled={copying !== null}
                className="text-sm px-3 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-60"
              >
                {copying === 'worker' ? 'Copying…' : 'Worker SMS Copy'}
              </button>
            </div>
            <Link
              href={`/admin/bookings/${booking?.id}`}
              className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              အသေးစိတ် ပြင်ဆင်ရန် Booking page သို့
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
