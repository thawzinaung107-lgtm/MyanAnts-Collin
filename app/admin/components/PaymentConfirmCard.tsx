'use client'

import { useState } from 'react'
import { CheckCircle, Loader2 } from 'lucide-react'
import { confirmPaymentAction } from '../actions'
import { formatMMK } from '@/lib/admin-formatters'

const PAYMENT_CHANNELS = ['KBZPay', 'WavePay', 'CB Pay', 'MMQR', 'KBZ', 'CB', 'AYA', 'Cash', 'Bank Transfer']

interface Props {
  bookingId: string
  totalPrice: number
  paymentConfirmedAt: string | null
  paymentChannel: string | null
  selectedMethod?: string | null
  paymentRef: string | null
  onConfirmed: () => void
}

export default function PaymentConfirmCard({
  bookingId,
  totalPrice,
  paymentConfirmedAt,
  paymentChannel,
  selectedMethod,
  paymentRef,
  onConfirmed,
}: Props) {
  const [channel, setChannel] = useState(selectedMethod ?? '')
  const [ref, setRef] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Optimistic: show confirmed state immediately on success without waiting for refetch
  const [confirmedOptimistic, setConfirmedOptimistic] = useState(false)

  const isConfirmed = !!paymentConfirmedAt || confirmedOptimistic

  // ── Already confirmed ────────────────────────────────────────────────────────
  if (isConfirmed) {
    const channelLabel = paymentChannel || channel || '—'
    const refValue = paymentRef || ref || null
    const confirmedDate = paymentConfirmedAt
      ? new Date(paymentConfirmedAt).toLocaleString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null

    return (
      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">
          ငွေပေးချေမှု
        </h2>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
            <CheckCircle size={14} className="shrink-0" />
            ငွေလက်ခံပြီး
          </div>
          <p className="text-xs text-zinc-600">
            ငွေပေးချေနည်း:{' '}
            <span className="font-medium">{channelLabel}</span>
          </p>
          {refValue && (
            <p className="text-xs text-zinc-600">
              Ref: <span className="font-mono font-medium">{refValue}</span>
            </p>
          )}
          <p className="text-xs text-zinc-500">
            ပမာဏ: {formatMMK(totalPrice)}
          </p>
          {confirmedDate && (
            <p className="text-xs text-zinc-400">{confirmedDate}</p>
          )}
        </div>
      </div>
    )
  }

  // ── Confirmation form ────────────────────────────────────────────────────────
  async function handleConfirm() {
    if (!channel) {
      setError('ငွေပေးချေနည်း ရွေးပါ')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await confirmPaymentAction(bookingId, {
        payment_channel: channel,
        payment_ref: ref || undefined,
      })
      setConfirmedOptimistic(true)
      onConfirmed()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'မသိမ်းနိုင်ပါ')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5 space-y-4">
      <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
        ငွေပေးချေမှု အတည်ပြုချက်
      </h2>

      {/* Channel */}
      <div>
        <label className="block text-xs text-zinc-500 mb-1.5">
          ငွေပေးချေနည်း <span className="text-red-500">*</span>
        </label>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value)}
          className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672] focus:border-transparent"
        >
          <option value="">ရွေးပါ...</option>
          {PAYMENT_CHANNELS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Amount */}
      <div>
        <label className="block text-xs text-zinc-500 mb-1.5">ပေးချေရမည့် ပမာဏ</label>
        <div className="px-3 py-2 border border-zinc-200 rounded-lg bg-zinc-50 text-sm font-semibold text-zinc-800">
          {formatMMK(totalPrice)}
        </div>
      </div>

      {/* Ref */}
      <div>
        <label className="block text-xs text-zinc-500 mb-1.5">
          လွှဲပြေစာ နံပါတ် (ရှိလျှင်)
        </label>
        <input
          type="text"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          placeholder="TXN-123456"
          className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672] focus:border-transparent"
        />
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        onClick={handleConfirm}
        disabled={loading || !channel}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#29b672] hover:bg-[#24a062] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
      >
        {loading && <Loader2 size={13} className="animate-spin" />}
        ငွေလက်ခံပြီး
      </button>
    </div>
  )
}
