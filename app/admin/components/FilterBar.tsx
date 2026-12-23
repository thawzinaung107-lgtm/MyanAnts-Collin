'use client'

import type { Filters } from './AdminDashboard'
import type { Branch } from '@/types/database'

const BRANCHES: { value: Branch | 'all'; label: string }[] = [
  { value: 'all', label: 'All Branches' },
  { value: 'yangon', label: 'Yangon' },
  { value: 'mandalay', label: 'Mandalay' },
]

interface Props {
  filters: Filters
  onFiltersChange: (f: Filters) => void
  totalCount: number
}

export default function FilterBar({ filters, onFiltersChange, totalCount }: Props) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onFiltersChange({ ...filters, [key]: value })

  const hasActive = filters.search || filters.branch !== 'all' || filters.date

  const reset = () => onFiltersChange({ search: '', branch: 'all', date: '' })

  return (
    <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-[220px]">
          <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-zinc-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
          </span>
          <input
            type="text"
            placeholder="Search booking # or customer…"
            value={filters.search}
            onChange={(e) => set('search', e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg
              focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]
              placeholder:text-zinc-400"
          />
        </div>

        {/* Branch filter */}
        <select
          value={filters.branch}
          onChange={(e) => set('branch', e.target.value as Branch | 'all')}
          className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white
            focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] cursor-pointer"
        >
          {BRANCHES.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </select>

        {/* Date picker */}
        <input
          type="date"
          value={filters.date}
          onChange={(e) => set('date', e.target.value)}
          className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white
            focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] cursor-pointer"
        />

        {/* Result count + clear */}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-zinc-500">
            <span className="font-semibold text-zinc-800">{totalCount}</span> bookings
          </span>
          {hasActive && (
            <button
              onClick={reset}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-zinc-600
                border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12" />
              </svg>
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
