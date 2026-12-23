'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import type { BookingRow, DashboardStats, DashboardAlerts } from '../page'
import type { Branch } from '@/types/database'
import StatsCards from './StatsCards'
import FilterBar from './FilterBar'
import BookingTable from './BookingTable'
import DateRangeNav from './DateRangeNav'

export interface Filters {
  search: string
  branch: Branch | 'all'
  date: string // ISO date yyyy-mm-dd or empty string
}

interface Props {
  bookings: BookingRow[]
  stats: DashboardStats
  alerts: DashboardAlerts
  start: string
  end: string
  today: string
  onNewBooking?: () => void
}

export default function AdminDashboard({ bookings, stats, alerts, start, end, today, onNewBooking }: Props) {
  const [filters, setFilters] = useState<Filters>({
    search: '',
    branch: 'all',
    date: '',
  })

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      // Text search: booking number, customer name, or phone
      if (filters.search.trim()) {
        const q = filters.search.toLowerCase()
        const matchesNumber = b.booking_number.toLowerCase().includes(q)
        const matchesName = b.customer?.name.toLowerCase().includes(q) ?? false
        const matchesPhone = b.customer?.phone.includes(q) ?? false
        if (!matchesNumber && !matchesName && !matchesPhone) return false
      }
      // Branch filter
      if (filters.branch !== 'all' && b.branch !== filters.branch) return false
      // Date filter (client-side, within the already-fetched range)
      if (filters.date && b.service_date !== filters.date) return false
      return true
    })
  }, [bookings, filters])

  // Compute range label for stats cards
  const isSingleDay = start === end
  const rangeLabel = isSingleDay
    ? (start === today
        ? 'ဒီနေ့'
        : new Date(start + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))
    : `${new Date(start + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${new Date(end + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`

  const totalIssues =
    Number(alerts?.lowRatings ?? 0) +
    Number(alerts?.openComplaints ?? 0) +
    Number(alerts?.noShows ?? 0)
  const showAlerts = totalIssues > 0
  const alertCardClass =
    totalIssues >= 3
      ? 'bg-red-50 border-red-200'
      : 'bg-amber-50 border-amber-200'

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">မြန်အံ့ Admin</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Booking စီမံခန့်ခွဲမှု</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onNewBooking}
            className="text-sm bg-[#29b672] hover:bg-[#34c47e] text-white font-medium
              px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
          >
            + Booking အသစ်
          </button>
          <div className="flex items-center gap-2">
            <DateRangeNav start={start} end={end} today={today} basePath="/admin" />
          </div>
        </div>
      </div>

      {showAlerts && (
        <div className={`rounded-xl border px-4 py-3 ${alertCardClass}`}>
          <div className="flex items-start gap-2 text-sm">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
            <div className="space-y-1">
              <div>
                <Link href="/admin/workers" className="text-zinc-800 hover:underline">
                  Low rating: {alerts?.lowRatings ?? 0} ခု
                </Link>
              </div>
              <div>
                <Link
                  href={alerts?.firstComplaintWorkerId ? `/admin/workers/${alerts.firstComplaintWorkerId}` : '/admin/workers'}
                  className="text-zinc-800 hover:underline"
                >
                  Open complaints: {alerts?.openComplaints ?? 0} ခု
                </Link>
              </div>
              <div className="text-zinc-800">No-show: {alerts?.noShows ?? 0} ခု</div>
            </div>
          </div>
        </div>
      )}

      {/* Stats Row */}
      <StatsCards stats={stats} rangeLabel={rangeLabel} />

      {/* Filter Bar */}
      <FilterBar filters={filters} onFiltersChange={setFilters} totalCount={filtered.length} />

      {/* Booking Table */}
      <BookingTable bookings={filtered} />
    </div>
  )
}
