'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { formatMMK } from '@/lib/admin-formatters'
import { useToast } from '@/app/admin/components/ToastProvider'
import {
  updateServicePriceAction,
  updateAddonPriceAction,
  updateDynamicPriceAction,
} from '@/app/admin/actions'

export type EditPriceEntity = {
  id: string
  name: string
  currentPrice: number | null
  isBoolean?: boolean
  type: 'service' | 'addon' | 'setting' | 'service_weekend'
}

interface Props {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  entity: EditPriceEntity | null
}

export default function EditPriceModal({ isOpen, onClose, onSuccess, entity }: Props) {
  const { showToast } = useToast()
  const [newPrice, setNewPrice] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (isOpen && entity) {
      setNewPrice(entity.isBoolean ? String(entity.currentPrice ?? 0) : '')
      setReason('')
    }
  }, [isOpen, entity])

  if (!isOpen || !entity) return null

  const newPriceNum = newPrice === '' ? null : Number(newPrice)
  const reasonTrim = reason.trim()
  const isValid = reasonTrim.length >= 10 && ((entity.type === 'service_weekend' && newPriceNum === null) ||
    (newPriceNum !== null && Number.isInteger(newPriceNum) && newPriceNum >= (entity.type === 'setting' ? 0 : 1000)))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!entity || !isValid || submitting) return
    const target = entity
    setSubmitting(true)
    try {
      const res =
        target.type === 'service'
          ? await updateServicePriceAction(target.id, newPriceNum!, reasonTrim)
          : target.type === 'addon' ? await updateAddonPriceAction(target.id, newPriceNum!, reasonTrim)
          : await updateDynamicPriceAction(target.type, target.id, newPriceNum, reasonTrim)

      if (res.success) {
        showToast('စျေးနှုန်း သိမ်းဆည်းပြီးပါပြီ', 'success')
        onSuccess()
        onClose()
      } else {
        showToast(res.error ?? 'မအောင်မြင်ပါ', 'error')
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'မအောင်မြင်ပါ', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-price-title"
      >
        <form onSubmit={handleSubmit}>
          <div className="px-5 py-4 border-b border-zinc-100">
            <h3 id="edit-price-title" className="text-base font-semibold text-zinc-900">
              စျေးနှုန်း ပြင်ဆင်
            </h3>
            <p className="text-xs text-zinc-500 mt-1 truncate" title={entity.name}>
              {entity.name}
            </p>
          </div>

          <div className="px-5 py-4 space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                လက်ရှိစျေး
              </label>
              <p className="mt-1 text-sm font-medium text-zinc-800 tabular-nums">
                {entity.currentPrice === null ? '—' : entity.isBoolean ? (entity.currentPrice ? 'On' : 'Off') : formatMMK(entity.currentPrice)}
              </p>
            </div>

            <div>
              <label htmlFor="new-price" className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                စျေးအသစ် <span className="text-red-500">*</span>
              </label>
              {entity.isBoolean ? (
                <select id="new-price" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2">
                  <option value="0">Off</option><option value="1">On</option>
                </select>
              ) : (
                <input id="new-price" type="number" inputMode="numeric" min={entity.type === 'setting' ? 0 : 1000} step={1}
                  required={entity.type !== 'service_weekend'} value={newPrice} onChange={(e) => setNewPrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900" placeholder={entity.type === 'service_weekend' ? 'Clear for no weekend price' : '50000'} />
              )}
            </div>

            <div>
              <label htmlFor="price-reason" className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                အကြောင်းပြချက် <span className="text-red-500">*</span>
              </label>
              <textarea
                id="price-reason"
                required
                minLength={10}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="ဘာကြောင့် စျေးပြောင်းလဲတာလဲ?"
                className="mt-1 w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-300 resize-y min-h-[80px]"
              />
              <p className="text-[11px] text-zinc-400 mt-1">အနည်းဆုံး ၁၀ လုံး</p>
            </div>
          </div>

          <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => !submitting && onClose()}
              className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || submitting}
              className="px-4 py-2 text-sm rounded-lg bg-[#29b672] hover:bg-[#24a062] text-white transition-colors disabled:opacity-50 disabled:pointer-events-none inline-flex items-center gap-2"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
