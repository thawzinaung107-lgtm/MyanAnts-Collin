'use client'

import { useState } from 'react'

export default function ResolveComplaintModal({
  open,
  canReactivate,
  loading,
  onClose,
  onSubmit,
}: {
  open: boolean
  canReactivate: boolean
  loading?: boolean
  onClose: () => void
  onSubmit: (payload: { action_taken: string; reactivate_worker: boolean }) => Promise<void> | void
}) {
  const [actionTaken, setActionTaken] = useState('')
  const [reactivate, setReactivate] = useState(false)
  const [error, setError] = useState('')
  if (!open) return null

  async function submit() {
    if (!actionTaken.trim()) {
      setError('Action taken ဖြည့်ပေးပါ')
      return
    }
    setError('')
    await onSubmit({ action_taken: actionTaken.trim(), reactivate_worker: reactivate })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl">
        <div className="px-5 py-4 border-b border-zinc-100">
          <h3 className="text-base font-semibold text-zinc-900">Complaint Resolve</h3>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Action taken <span className="text-red-500">*</span></label>
            <textarea
              rows={4}
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            />
          </div>
          {canReactivate && (
            <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={reactivate}
                onChange={(e) => setReactivate(e.target.checked)}
              />
              Worker ပြန် activate မည်
            </label>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
          <button onClick={() => void submit()} disabled={loading} className="px-4 py-2 text-sm bg-[#29b672] text-white rounded-lg hover:bg-[#24a062] disabled:opacity-60">
            Submit
          </button>
        </div>
      </div>
    </div>
  )
}
