'use client'

import { useState, useEffect, useTransition } from 'react'
import type { BookingRow } from '../page'
import type { AvailableWorker } from '@/lib/booking-engine'
import { assignWorkerAction } from '../actions'
import { assignWorkerDetailAction } from '../actions'
import { tierLabel } from '@/lib/admin-formatters'

interface Props {
  booking: BookingRow
  onDone: () => void
  directAssign?: boolean
}

export default function AssignWorkerPanel({ booking: b, onDone, directAssign = false }: Props) {
  const [workers, setWorkers] = useState<AvailableWorker[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [isLead, setIsLead] = useState(true)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const tier = b.service?.tier ?? 'standard'

  useEffect(() => {
    if (!b.service_date || !b.shift || !tier) return

    setLoading(true)
    fetch(
      `/api/admin/available-workers?date=${b.service_date}&shift=${b.shift}&tier=${tier}&branch=${b.branch}&include_conflicts=1`
    )
      .then((r) => r.json())
      .then((data) => {
        setWorkers(data.workers ?? [])
        if (data.workers?.length) {
          const first = data.workers.find((worker: AvailableWorker) => !worker.hasConflict) ?? data.workers[0]
          setSelectedId(first.id)
        }
      })
      .catch(() => setError('ဝန်ထမ်း စာရင်း ရယူ၍ မရပါ'))
      .finally(() => setLoading(false))
  }, [b.service_date, b.shift, tier, b.branch])

  function handleSubmit() {
    if (!selectedId) return
    setError(null)

    const fd = new FormData()
    fd.set('bookingId', b.id)
    fd.set('workerId', selectedId)
    fd.set('isLead', String(isLead))

    startTransition(async () => {
      try {
        if (directAssign) await assignWorkerDetailAction(b.id, selectedId)
        else await assignWorkerAction(fd)
        onDone()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Assignment failed')
      }
    })
  }

  const selected = workers.find((w) => w.id === selectedId)
  const paymentConfirmed = Boolean((b as BookingRow & { payment_confirmed?: boolean }).payment_confirmed)

  return (
    <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-sky-900 flex items-center gap-2">
          <span>👷</span> ဝန်ထမ်း ရွေးချယ်ရန်
        </h4>
        <button
          onClick={onDone}
          className="text-sky-400 hover:text-sky-600 text-xs underline"
        >
          Cancel
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-sky-600">
          <div className="w-4 h-4 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
          ဝန်ထမ်း စာရင်း ရှာဖွေနေသည်…
        </div>
      )}

      {!loading && workers.length === 0 && (
        <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
          ⚠️ ဒီနေ့ ဒီချိန်မှာ{' '}
          {tier === 'vip' ? 'Gold (VIP)' : tierLabel(tier)} ဝန်ထမ်း မရရှိနိုင်ပါဘူး။
        </div>
      )}

      {!loading && workers.length > 0 && (
        <>
          {/* Worker selector */}
          <div>
            <label className="text-xs font-medium text-sky-800 block mb-1.5">
              ဝန်ထမ်း ရွေးပါ — {tier === 'vip' ? '⭐ Gold workers only' : `${tierLabel(tier)} workers`}
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-sky-300 rounded-lg bg-white
                focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.township ? ` (${w.township})` : ''}
                  {w.tier === 'vip' ? ' ⭐' : ''}
                  {w.hasConflict ? ` · ⚠ ${w.conflictBookingNumber ?? 'conflict'}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Selected worker preview */}
          {selected && (
            <div className="bg-white border border-sky-200 rounded-lg p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-sky-100 flex items-center justify-center
                text-sky-700 font-bold text-sm flex-shrink-0">
                {selected.name[0].toUpperCase()}
              </div>
              <div className="text-sm">
                <p className="font-semibold text-gray-900">{selected.name}</p>
                <p className="text-gray-400 text-xs">
                  {selected.tier === 'vip' ? '⭐ Gold' : tierLabel(selected.tier)}
                  {selected.township ? ` · ${selected.township}` : ''}
                </p>
                {selected.hasConflict && (
                  <p className="mt-1 text-xs font-medium text-amber-700">
                    ⚠ ဒီအချိန်မှာ {selected.conflictBookingNumber ?? 'အခြား booking'} ရှိပြီးသားပါ
                  </p>
                )}
                <span className={`inline-block mt-1 text-xs font-medium px-1.5 py-0.5 rounded border ${
                  selected.employment_type === 'full_time'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-zinc-50 text-zinc-500 border-zinc-200'
                }`}>
                  {selected.employment_type === 'full_time' ? 'အမြဲတမ်း' : 'အချိန်ပိုင်း'}
                </span>
              </div>
            </div>
          )}

          {/* Lead toggle (for 2-person team bookings) */}
          {b.team_size > 1 && (
            <label className="flex items-center gap-2.5 cursor-pointer text-sm text-sky-800">
              <input
                type="checkbox"
                checked={isLead}
                onChange={(e) => setIsLead(e.target.checked)}
                className="w-4 h-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
              />
              Team Lead အဖြစ် သတ်မှတ်မည်
            </label>
          )}

          {/* Stage 1 info preview */}
          <div className="bg-sky-100 rounded-lg p-3 text-xs text-sky-700 space-y-0.5">
            <p className="font-semibold mb-1">📨 Stage 1 — Viber offer (Phase 4 မှ ပို့မည်):</p>
            <p>📅 {b.service_date}</p>
            <p>⏰ {b.shift === 'morning' ? '9:00 AM – 12:00 PM' : '2:00 PM – 5:00 PM'}</p>
            <p>🧹 {b.service?.name ?? '—'}</p>
            <p>📍 {b.customer?.township ?? '—'} (township only)</p>
            <p className="text-sky-500 mt-1">
              ← Customer name, phone, address = Phase 3 မပါ
            </p>
          </div>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              ❌ {error}
            </p>
          )}

          <button
            onClick={handleSubmit}
            disabled={!selectedId || isPending || !paymentConfirmed}
            className="w-full py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50
              text-white text-sm font-semibold rounded-lg transition-colors
              flex items-center justify-center gap-2"
          >
            {isPending ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Assigning…
              </>
            ) : (
              '✓ Offer ပေးမည် (Viber offer stage)'
            )}
          </button>
          {!paymentConfirmed && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              ငွေပေးချေမှု အတည်ပြုပြီးမှသာ Worker တာဝန်ပေးနိုင်ပါသည်။
            </p>
          )}
        </>
      )}
    </div>
  )
}
