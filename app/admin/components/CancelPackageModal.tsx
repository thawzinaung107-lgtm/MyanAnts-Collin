'use client'

import { useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'

const REASONS = ['Customer request', 'Payment issue', 'Service complaint', 'Relocated', 'Other'] as const

export default function CancelPackageModal({
  open,
  onClose,
  onConfirm,
  remainingSessions,
  futureBookingsCount,
  loading,
}: {
  open: boolean
  onClose: () => void
  onConfirm: (reason: string, notes: string) => Promise<void>
  remainingSessions: number
  futureBookingsCount: number
  loading: boolean
}) {
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  if (!open) return null

  async function handleConfirm() {
    if (!reason) {
      setError('အကြောင်းပြချက် ရွေးပေးပါ')
      return
    }
    setError('')
    await onConfirm(reason, notes)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div
        className="absolute inset-0"
        onClick={() => {
          if (!loading) onClose()
        }}
      />
      <div className="relative w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900">Package ဖျက်သိမ်းမည်</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-1 rounded hover:bg-zinc-100 text-zinc-500 disabled:opacity-40"
          >
            <X size={14} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="block text-xs text-zinc-500 mb-1">
              အကြောင်းပြချက် <span className="text-red-500">*</span>
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            >
              <option value="">အကြောင်းပြချက် ရွေးပါ</option>
              {REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">မှတ်ချက်</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
              placeholder="မှတ်ချက် (optional)"
            />
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>Session {remainingSessions} ခု ကျန်ရှိပါသေးတယ်။ ဖျက်သိမ်းပြီးရင် ပြန်အသုံးပြု၍ မရပါ။</span>
          </div>

          {futureBookingsCount > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              ဆက်စပ် booking {futureBookingsCount} ခု ပါ cancel ဖြစ်မှာ ဖြစ်ပါတယ်။
            </div>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50 disabled:opacity-40"
          >
            မလုပ်တော့ပါ
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={!reason || loading}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60"
          >
            ဖျက်သိမ်းမည်
          </button>
        </div>
      </div>
    </div>
  )
}
