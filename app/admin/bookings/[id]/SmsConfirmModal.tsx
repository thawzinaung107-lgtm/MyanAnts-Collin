'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'

interface Props {
  isOpen: boolean
  smsType: 'worker' | 'customer'
  onConfirmSent: () => Promise<void>
  onClose: () => void
}

export default function SmsConfirmModal({ isOpen, smsType, onConfirmSent, onClose }: Props) {
  const [loading, setLoading] = useState(false)

  if (!isOpen) return null

  async function handleConfirm() {
    if (loading) return
    setLoading(true)
    try {
      await onConfirmSent()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={() => !loading && onClose()}
    >
      <div
        className="w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 py-4 border-b border-zinc-100">
          <h3 className="text-base font-semibold text-zinc-900">SMS ပို့ပြီးပြီလား?</h3>
          <p className="text-xs text-zinc-500 mt-1 capitalize">{smsType} SMS</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-sm text-zinc-600 whitespace-pre-wrap">
            ဖုန်းကနေ SMS ပို့ပြီးပြီဆိုရင် Yes ။ ပို့မထားဘူးဆို No ။
          </p>
        </div>
        <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50 disabled:opacity-60"
          >
            No, not yet
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={loading}
            className="px-4 py-2 text-sm rounded-lg transition-colors bg-[#29b672] hover:bg-[#24a062] text-white disabled:opacity-60 inline-flex items-center gap-2"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            Yes, SMS sent
          </button>
        </div>
      </div>
    </div>
  )
}
