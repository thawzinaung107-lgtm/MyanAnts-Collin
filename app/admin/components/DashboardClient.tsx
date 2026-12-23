'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import type { BookingRow, DashboardStats, DashboardAlerts } from '../page'
import AdminDashboard from './AdminDashboard'
import NewBookingForm from './NewBookingForm'

interface Props {
  bookings: BookingRow[]
  stats: DashboardStats
  alerts: DashboardAlerts
  start: string
  end: string
  today: string
  initialCustomerId?: string
  initialPackageId?: string
}

export default function DashboardClient({ bookings, stats, alerts, start, end, today, initialCustomerId, initialPackageId }: Props) {
  const router = useRouter()
  const [showNewBooking, setShowNewBooking] = useState(false)

  const openModal = useCallback(() => setShowNewBooking(true), [])
  const closeModal = useCallback(() => setShowNewBooking(false), [])

  // Auto-open modal when arriving from Package Detail page
  useEffect(() => {
    if (initialCustomerId) setShowNewBooking(true)
  }, [initialCustomerId])

  const handleSuccess = useCallback(() => {
    setShowNewBooking(false)
    router.refresh()
  }, [router])

  // Close on Escape key
  useEffect(() => {
    if (!showNewBooking) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') closeModal()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [showNewBooking, closeModal])

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (showNewBooking) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [showNewBooking])

  return (
    <>
      <AdminDashboard bookings={bookings} stats={stats} alerts={alerts} start={start} end={end} today={today} onNewBooking={openModal} />

      {/* Full-screen modal overlay */}
      {showNewBooking && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm overflow-y-auto"
          onClick={(e) => {
            // Close if clicking the backdrop (not the card)
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div className="flex min-h-full items-start justify-center px-4 py-8">
            <div
              className="relative bg-white rounded-xl shadow-2xl w-full max-w-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sticky header bar */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
                <h2 className="text-base font-semibold text-gray-900">Booking အသစ်</h2>
                <button
                  onClick={closeModal}
                  className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                  aria-label="Close"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Form body */}
              <div className="px-6 py-6">
                <NewBookingForm
                  onClose={closeModal}
                  onSuccess={handleSuccess}
                  initialCustomerId={initialCustomerId}
                  initialPackageId={initialPackageId}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
