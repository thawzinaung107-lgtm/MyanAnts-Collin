'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'
import AssignWorkerPanel from './AssignWorkerPanel'

interface AssignWorkerModalProps {
  bookingId: string
  serviceTier: string
  serviceDate: string
  shift: string
  branch: string
  paymentConfirmed?: boolean
  onClose: () => void
  onDone: () => void
}

export default function AssignWorkerModal({
  bookingId,
  serviceTier,
  serviceDate,
  shift,
  branch,
  paymentConfirmed = false,
  onClose,
  onDone,
}: AssignWorkerModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [onClose])

  // Path C+ deliberate degradations: Lead toggle hidden (use detail page),
  // service.name + township shown as '—' (admin has booking_number + customer)
  const syntheticBooking = {
    id: bookingId,
    service: { tier: serviceTier, name: '—' },
    service_date: serviceDate,
    shift,
    branch,
    team_size: 1,
    customer: { township: '—' },
    payment_confirmed: paymentConfirmed,
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-xl border border-zinc-200 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900">
            Worker တာဝန်ပေးရန်
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-100 text-zinc-500"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
        <div className="px-5 py-4">
          {/* AssignWorkerPanel typed as Dashboard's joined BookingRow but only
              reads service.tier/name, service_date, shift, branch, id,
              team_size, customer.township at runtime. 8-field synthetic shape
              above covers every access; cast bridges the structural gap. */}
          <AssignWorkerPanel
            booking={syntheticBooking as any}
            directAssign
            onDone={onDone}
          />
        </div>
      </div>
    </div>
  )
}
