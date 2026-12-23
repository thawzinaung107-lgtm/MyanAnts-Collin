'use client'

import { useState } from 'react'
import { Star, X } from 'lucide-react'

interface Props {
  open: boolean
  scheduledHours: number
  loading?: boolean
  onClose: () => void
  onSubmit: (payload: {
    rating: number
    actual_hours: number
    overtime_hours: number
    supply_pickup: boolean
    notes: string
  }) => Promise<void> | void
}

export default function CompleteRatingModal({
  open,
  scheduledHours,
  loading = false,
  onClose,
  onSubmit,
}: Props) {
  const [rating, setRating] = useState(0)
  const [actualHours, setActualHours] = useState<number>(scheduledHours || 3)
  const [overtimeHours, setOvertimeHours] = useState<number>(0)
  const [supplyPickup, setSupplyPickup] = useState(false)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  async function handleSubmit() {
    if (rating < 1 || rating > 5) {
      setError('Rating ရွေးပေးပါ')
      return
    }
    if (actualHours <= 0) {
      setError('Actual hours မှန်ကန်စွာ ဖြည့်ပါ')
      return
    }
    if (overtimeHours < 0) {
      setError('Overtime hours မှန်ကန်စွာ ဖြည့်ပါ')
      return
    }
    setError(null)
    await onSubmit({
      rating,
      actual_hours: actualHours,
      overtime_hours: overtimeHours,
      supply_pickup: supplyPickup,
      notes,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/30"
      />
      <div className="relative bg-white rounded-xl shadow-xl border border-zinc-200 w-full max-w-md mx-4 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-800">Worker Rating</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-100 text-zinc-500"
          >
            <X size={14} />
          </button>
        </div>

        <div>
          <p className="text-xs text-zinc-500 mb-1.5">Star rating <span className="text-red-500">*</span></p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setRating(v)}
                className="p-1"
                aria-label={`Rate ${v}`}
              >
                <Star
                  size={18}
                  className={v <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Actual hours</label>
            <input
              type="number"
              min={0}
              step="0.5"
              value={actualHours}
              onChange={(e) => setActualHours(Number(e.target.value))}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Overtime hours</label>
            <input
              type="number"
              min={0}
              step="0.5"
              value={overtimeHours}
              onChange={(e) => setOvertimeHours(Number(e.target.value))}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
          <input
            type="checkbox"
            checked={supplyPickup}
            onChange={(e) => setSupplyPickup(e.target.checked)}
          />
          ပစ္စည်း ရုံးကနေ ယူသွားတယ်
        </label>

        <div>
          <label className="block text-xs text-zinc-500 mb-1">Notes</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            placeholder="Optional notes"
          />
        </div>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</p>
        )}

        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={loading}
          className="w-full px-4 py-2.5 bg-[#29b672] text-white rounded-lg text-sm font-semibold hover:bg-[#24a062] disabled:opacity-60"
        >
          Rating ပေးမည်
        </button>
      </div>
    </div>
  )
}
