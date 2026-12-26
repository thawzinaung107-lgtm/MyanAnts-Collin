'use client'

import { useState, useTransition } from 'react'
import type { BookingRow } from '../page'
import { cancelBookingAction, type CancellationReason } from '../actions'
import { formatMMK } from '@/lib/admin-formatters'

interface Props {
  booking: BookingRow
  onDone: () => void
}

/** Mirrors calcCancellationFee() from booking-engine — display only, real calc is server-side */
function computeDisplayFee(booking: BookingRow): number {
  const today = new Date().toISOString().split('T')[0]
  if (booking.service_date !== today) return 0
  const bp = booking.service?.duration_hours
    ? Math.ceil(booking.base_price / booking.service.duration_hours)
    : 0
  return bp
}

export default function CancelDialog({ booking: b, onDone }: Props) {
  const displayFee = computeDisplayFee(b)
  const isSameDay = b.service_date === new Date().toISOString().split('T')[0]
  const [confirmed, setConfirmed] = useState(false)
  const [reason, setReason] = useState<CancellationReason>('customer_cancelled')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleCancel() {
    const fd = new FormData()
    fd.set('bookingId', b.id)
    fd.set('cancelReason', reason)

    startTransition(async () => {
      try {
        await cancelBookingAction(fd)
        onDone()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Cancellation failed')
      }
    })
  }

  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-red-900 flex items-center gap-2">
          <span>⚠️</span> Booking ဖျက်မည်
        </h4>
        <button
          onClick={onDone}
          className="text-red-400 hover:text-red-600 text-xs underline"
        >
          မဖျက်တော့
        </button>
      </div>

      {/* Booking summary */}
      <div className="bg-white border border-red-200 rounded-lg p-3 text-sm space-y-1">
        <p className="font-semibold text-gray-900">{b.booking_number}</p>
        <p className="text-gray-600">{b.service?.name ?? '—'}</p>
        <p className="text-gray-500 text-xs">
          {b.service_date} · {b.shift === 'morning' ? '9:00 AM' : '2:00 PM'}
        </p>
      </div>

      {/* Fee calculation */}
      <div className={`rounded-lg p-3 text-sm space-y-2 ${isSameDay ? 'bg-red-100 border border-red-200' : 'bg-green-50 border border-green-200'}`}>
        {isSameDay ? (
          <>
            <p className="font-semibold text-red-800">
              ⚡ ယနေ့ Booking ဖျက်ခြင်း — Cancellation Fee ကောက်မည်
            </p>
            <div className="flex items-center justify-between text-red-900">
              <span>First-hour rate ({b.service?.duration_hours}hr ÷ 1):</span>
              <span className="font-bold">{formatMMK(displayFee)}</span>
            </div>
            <p className="text-xs text-red-600">
              Formula: base_price ÷ duration_hours = {formatMMK(b.base_price)} ÷ {b.service?.duration_hours} = {formatMMK(displayFee)}
            </p>
          </>
        ) : (
          <p className="font-semibold text-green-800">
            ✅ ဒါနေ့ မဟုတ်သောကြောင့် Free Cancel ဖြစ်သည် — Fee = 0
          </p>
        )}
      </div>

      {/* Confirmation checkbox */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-red-800">ပယ်ဖျက်ရသည့် အကြောင်းပြချက်</p>
        {([
          ['customer_cancelled', 'Customer cancelled'],
          ['no_worker_available', 'No worker available'],
          ['other', 'Other'],
        ] as const).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm text-red-800">
            <input type="radio" name="cancel-reason" checked={reason === value} onChange={() => setReason(value)} />
            {label}
          </label>
        ))}
      </div>

      <label className="flex items-start gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded border-red-300 text-red-600 focus:ring-red-500"
        />
        <span className="text-sm text-red-800">
          Booking {b.booking_number} ကို ဖျက်မည်ဆိုသည်ကို သေချာသည်
          {isSameDay && ` (Cancellation Fee: ${formatMMK(displayFee)} ကောက်မည်)`}.
        </span>
      </label>

      {error && (
        <p className="text-xs text-red-700 bg-red-100 border border-red-300 rounded-lg px-3 py-2">
          ❌ {error}
        </p>
      )}

      <button
        onClick={handleCancel}
        disabled={!confirmed || isPending}
        className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50
          text-white text-sm font-semibold rounded-lg transition-colors
          flex items-center justify-center gap-2"
      >
        {isPending ? (
          <>
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ဖျက်နေသည်…
          </>
        ) : (
          '✕ Booking ဖျက်မည်'
        )}
      </button>
    </div>
  )
}
