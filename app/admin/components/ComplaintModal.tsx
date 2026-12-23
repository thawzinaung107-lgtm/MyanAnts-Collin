'use client'

import { useState } from 'react'
import { X } from 'lucide-react'

type RecentBooking = { id: string; booking_number: string; service_date?: string | null }

export default function ComplaintModal({
  open,
  recentBookings,
  initialBookingId,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean
  recentBookings: RecentBooking[]
  initialBookingId?: string | null
  onClose: () => void
  onSubmit: (payload: { booking_id: string | null; level: 1 | 2 | 3; description: string }) => Promise<void> | void
  loading?: boolean
}) {
  const [bookingId, setBookingId] = useState<string>(initialBookingId ?? '')
  const [level, setLevel] = useState<1 | 2 | 3>(1)
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  if (!open) return null

  async function handleSubmit() {
    if (!description.trim()) {
      setError('Description ဖြည့်ပေးပါ')
      return
    }
    setError('')
    await onSubmit({
      booking_id: bookingId || null,
      level,
      description: description.trim(),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900">Complaint တင်မည်</h3>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-zinc-100 text-zinc-500">
            <X size={14} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Booking (optional)</label>
            <select
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            >
              <option value="">ရွေးမထားပါ</option>
              {(recentBookings ?? []).map((b) => (
                <option key={b?.id} value={b?.id}>
                  {b?.booking_number} {b?.service_date ? `(${b.service_date})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Level <span className="text-red-500">*</span></label>
            <select
              value={String(level)}
              onChange={(e) => setLevel(Number(e.target.value) as 1 | 2 | 3)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            >
              <option value="1">Level 1: Rating နိမ့် (fine 2,000 ks)</option>
              <option value="2">Level 2: Complaint တင် (fine 5,000 ks)</option>
              <option value="3">Level 3: ပစ္စည်းပျက်စီး/ပျောက် (suspend)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Description <span className="text-red-500">*</span></label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            />
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
          <button onClick={() => void handleSubmit()} disabled={loading} className="px-4 py-2 text-sm bg-[#29b672] text-white rounded-lg hover:bg-[#24a062] disabled:opacity-60">
            Complaint တင်မည်
          </button>
        </div>
      </div>
    </div>
  )
}
