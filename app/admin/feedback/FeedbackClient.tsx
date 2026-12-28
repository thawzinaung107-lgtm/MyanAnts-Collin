'use client'

import { Fragment, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tierLabel } from '@/lib/admin-formatters'
import type { FeedbackRow } from './actions'

type RatingFilter = 'all' | 5 | 4 | 3 | 2 | 1

function shiftPill(shift: string | null) {
  if (shift === 'morning') {
    return { label: 'Morning (9-12)', className: 'bg-[#fef3c7] text-[#92400e]' }
  }
  if (shift === 'noon') {
    return { label: 'Afternoon (2-5)', className: 'bg-[#dbeafe] text-[#1e40af]' }
  }
  return { label: 'Full day (9-5)', className: 'bg-[#ede9fe] text-[#5b21b6]' }
}

function relativeTime(iso: string) {
  const now = Date.now()
  const then = new Date(iso).getTime()
  const diffSec = Math.max(1, Math.floor((now - then) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

function groupDateLabel(date: string) {
  const dt = new Date(`${date}T00:00:00`)
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function FeedbackClient({
  initialFeedbacks,
  stats,
}: {
  initialFeedbacks: FeedbackRow[]
  stats: { total: number; average: number; thisWeek: number; lowCount: number }
}) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all')
  const [thisWeekOnly, setThisWeekOnly] = useState(false)
  const [hasCommentOnly, setHasCommentOnly] = useState(false)

  const weekAgo = useMemo(() => {
    const dt = new Date()
    dt.setDate(dt.getDate() - 7)
    return dt
  }, [])

  const ratingCounts = useMemo(() => {
    const counts = { all: initialFeedbacks.length, 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
    for (const row of initialFeedbacks) {
      const n = Number(row.rating)
      if (n >= 1 && n <= 5) counts[n as 1 | 2 | 3 | 4 | 5] += 1
    }
    return counts
  }, [initialFeedbacks])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return initialFeedbacks.filter((row) => {
      if (ratingFilter !== 'all' && Number(row.rating) !== ratingFilter) return false
      if (thisWeekOnly && new Date(row.submitted_at) < weekAgo) return false
      if (hasCommentOnly && !row.comment?.trim()) return false

      if (!q) return true
      const haystack = [
        row.customer_name ?? '',
        row.customer_phone ?? '',
        row.worker_name ?? '',
        row.order_number ?? '',
        row.tags?.join(' ') ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [initialFeedbacks, search, ratingFilter, thisWeekOnly, hasCommentOnly, weekAgo])

  const today = useMemo(() => new Date().toISOString().split('T')[0], [])

  const grouped = useMemo(
    () =>
      Object.entries(
        filtered.reduce((acc, row) => {
          const key = row.service_date ?? 'Unknown'
          ;(acc[key] ??= []).push(row)
          return acc
        }, {} as Record<string, FeedbackRow[]>)
      ).sort(([a], [b]) => (a < b ? 1 : -1)),
    [filtered]
  )

  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-zinc-100 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-sm font-semibold text-zinc-700 flex items-center gap-2">
            Feedback စာရင်း
            <span className="bg-zinc-100 text-zinc-600 text-xs font-medium rounded-full px-2.5 py-0.5">
              {filtered.length}
            </span>
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-blue-500">
            <p className="text-xs text-zinc-500">Total</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.total}</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-amber-500">
            <p className="text-xs text-zinc-500">Average</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.average.toFixed(2)}★</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-green-500">
            <p className="text-xs text-zinc-500">This Week</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.thisWeek}</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white pl-3 pr-4 py-3 border-l-4 border-l-red-500">
            <p className="text-xs text-zinc-500">Low (≤3★)</p>
            <p className="text-lg font-semibold text-zinc-900">{stats.lowCount}</p>
          </div>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Customer / Worker အမည် · Booking # · Tag ရှာ..."
          className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400"
        />

        <div className="flex items-center gap-1.5 flex-wrap">
          {(['all', 5, 4, 3, 2, 1] as RatingFilter[]).map((pill) => {
            const active = ratingFilter === pill
            const label = pill === 'all' ? 'All' : `${pill}★`
            const count = pill === 'all' ? ratingCounts.all : ratingCounts[pill]
            return (
              <button
                key={String(pill)}
                onClick={() => setRatingFilter(pill)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#29b672] text-white'
                    : 'border border-zinc-200 text-zinc-600 hover:border-[#29b672] hover:text-[#29b672]'
                }`}
              >
                {label} ({count})
              </button>
            )
          })}

          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={() => setThisWeekOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                thisWeekOnly
                  ? 'bg-[#EEEDFE] text-[#3C3489]'
                  : 'border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              This Week
            </button>
            <button
              onClick={() => setHasCommentOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                hasCommentOnly
                  ? 'bg-zinc-100 text-zinc-700'
                  : 'border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              Has Comment
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-16 text-center">
          <p className="text-zinc-600 font-medium">Feedback မတွေ့ပါ</p>
          <p className="text-zinc-400 text-sm mt-1">Filter / Search ပြောင်းကြည့်ပါ</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase tracking-wide">
                <th className="text-left px-5 py-3 font-semibold">Booking #</th>
                <th className="text-left px-4 py-3 font-semibold">Customer</th>
                <th className="text-left px-4 py-3 font-semibold">ဝန်ဆောင်မှု</th>
                <th className="text-left px-4 py-3 font-semibold">ရက်စွဲ / အဆိုင်း</th>
                <th className="text-left px-4 py-3 font-semibold">Worker</th>
                <th className="text-left px-4 py-3 font-semibold">Rating + Tags</th>
                <th className="text-left px-4 py-3 font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {grouped.map(([date, rows]) => (
                <Fragment key={date}>
                  <tr>
                    <td
                      colSpan={7}
                      className="bg-zinc-50 px-5 py-2 text-xs font-semibold text-zinc-500 border-b border-zinc-100"
                    >
                      {date === 'Unknown' ? 'Unknown' : date === today ? 'Today' : groupDateLabel(date)}
                      <span className="ml-2 font-normal text-zinc-400">· {rows.length}</span>
                    </td>
                  </tr>
                  {rows.map((row) => {
                    const shift = shiftPill(row.shift)
                    const low = row.rating <= 3
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-[#f0faf4] cursor-pointer"
                        onClick={() =>
                          router.push(`/admin/bookings?search=${encodeURIComponent(row.order_number)}`)
                        }
                      >
                        <td className="px-5 py-4">
                          <div className="font-mono text-xs font-semibold text-blue-600">
                            {row.order_number}
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5">{row.service_date ?? '—'}</div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-medium text-zinc-900">{row.customer_name ?? '—'}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">{row.customer_phone ?? '—'}</div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-zinc-900">{row.service_type ?? '—'}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {row.service_tier ? tierLabel(row.service_tier) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-zinc-900">{row.service_date ?? '—'}</div>
                          <span
                            className={`inline-flex items-center mt-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${shift.className}`}
                          >
                            {shift.label}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-zinc-900">{row.worker_name || '—'}</td>
                        <td className="px-4 py-4">
                          <div className="text-amber-500">
                            {'★'.repeat(Math.max(0, Number(row.rating ?? 0)))}
                          </div>
                          <span className="inline-flex mt-1 rounded-full px-2 py-0.5 text-[11px] bg-emerald-50 text-emerald-700">
                            {row.source === 'order_feedback' ? row.channel === 'telegram' ? 'Telegram' : row.channel === 'messenger' ? 'Messenger' : 'Customer survey' : row.source === 'feedback' ? 'Review link' : 'Job completion'}
                          </span>
                          {row.tags?.length > 0 ? (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {row.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex rounded-full px-2 py-0.5 text-[11px] bg-zinc-100 text-zinc-600"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          ) : row.comment ? (
                            <p className={`text-xs mt-1 italic ${low ? 'text-red-600' : 'text-zinc-500'}`}>
                              &quot;{row.comment}&quot;
                            </p>
                          ) : (
                            <p className="text-xs mt-1 text-zinc-400 italic">No comment</p>
                          )}
                        </td>
                        <td className={`px-4 py-4 text-xs ${low ? 'text-[#dc2626]' : 'text-zinc-500'}`}>
                          {relativeTime(row.submitted_at)}
                        </td>
                      </tr>
                    )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
