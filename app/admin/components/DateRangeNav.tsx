'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react'
import { offsetDate, formatDateLong } from '@/lib/admin-formatters'
import { getWeekRange, getMonthRange, detectMode } from '@/lib/date-helpers'

interface DateRangeNavProps {
  start: string    // current range start (ISO date)
  end: string      // current range end (ISO date)
  today: string    // today's date (ISO date)
  basePath: string // e.g. '/admin/assignments' or '/admin'
}

function datePrefixLabel(date: string, today: string): string | null {
  if (date === today) return 'ဒီနေ့'
  if (date === offsetDate(today, 1)) return 'မနက်ဖြန်'
  if (date === offsetDate(today, -1)) return 'မနေ့က'
  return null
}

export default function DateRangeNav({ start, end, today, basePath }: DateRangeNavProps) {
  const router = useRouter()
  const [showRangePicker, setShowRangePicker] = useState(false)
  const [rangePickerPos, setRangePickerPos] = useState<{ top: number; right: number } | null>(null)
  const [rangeFrom, setRangeFrom] = useState(start)
  const [rangeTo, setRangeTo] = useState(end)

  const isSingleDay = start === end
  const viewMode = detectMode(start, end)

  function navUrl(range: { start: string; end: string }): string {
    if (range.start === range.end) {
      if (range.start === today) return basePath
      return `${basePath}?date=${range.start}`
    }
    return `${basePath}?start=${range.start}&end=${range.end}`
  }

  function shiftRange(direction: 1 | -1): { start: string; end: string } {
    if (viewMode === 'day') {
      const d = offsetDate(start, direction)
      return { start: d, end: d }
    }
    if (viewMode === 'week') {
      const s = new Date(start + 'T00:00:00')
      const e = new Date(end + 'T00:00:00')
      s.setDate(s.getDate() + direction * 7)
      e.setDate(e.getDate() + direction * 7)
      return { start: s.toISOString().split('T')[0], end: e.toISOString().split('T')[0] }
    }
    const d = new Date(start + 'T00:00:00')
    d.setMonth(d.getMonth() + direction)
    return getMonthRange(d.toISOString().split('T')[0])
  }

  // Close range picker on outside click
  useEffect(() => {
    function handleClick(ev: MouseEvent) {
      const t = ev.target
      if (!(t instanceof Element)) return
      if (t.closest('[data-range-picker]')) return
      if (t.closest('[data-range-picker-trigger]')) return
      setShowRangePicker(false)
    }
    document.addEventListener('click', handleClick)
    return () => document.removeEventListener('click', handleClick)
  }, [])

  const prefix = datePrefixLabel(start, today)

  return (
    <>
      {/* ── Fixed range picker dropdown ── */}
      {showRangePicker && rangePickerPos && (
        <div
          data-range-picker
          style={{ position: 'fixed', top: rangePickerPos.top, right: rangePickerPos.right, zIndex: 200 }}
          className="bg-white rounded-xl shadow-xl border border-zinc-200 p-4 w-72"
        >
          <label className="text-xs font-medium text-zinc-500">From</label>
          <input
            type="date"
            value={rangeFrom}
            onChange={(e) => {
              setRangeFrom(e.target.value)
              if (e.target.value > rangeTo) setRangeTo(e.target.value)
            }}
            className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm mt-1"
          />
          <label className="text-xs font-medium text-zinc-500 mt-3 block">To</label>
          <input
            type="date"
            value={rangeTo}
            min={rangeFrom}
            onChange={(e) => setRangeTo(e.target.value)}
            className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm mt-1"
          />
          <div className="flex gap-2 mt-4">
            <button
              onClick={() => setShowRangePicker(false)}
              className="flex-1 px-3 py-2 text-sm text-zinc-600 border border-zinc-200 rounded-lg hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (rangeFrom === rangeTo) {
                  if (rangeFrom === today) router.push(basePath)
                  else router.push(`${basePath}?date=${rangeFrom}`)
                } else {
                  router.push(`${basePath}?start=${rangeFrom}&end=${rangeTo}`)
                }
                setShowRangePicker(false)
              }}
              className="flex-1 px-3 py-2 text-sm text-white bg-[#29b672] rounded-lg hover:bg-[#34c47e]"
            >
              Apply
            </button>
          </div>
        </div>
      )}

      {/* Preset buttons */}
      <div className="flex items-center gap-1 mr-2">
        {(
          [
            { label: 'ဒီနေ့', getRange: () => ({ start: today, end: today }) },
            { label: 'ဒီအပတ်', getRange: () => getWeekRange(today) },
            { label: 'ဒီလ', getRange: () => getMonthRange(today) },
          ] as const
        ).map((preset) => {
          const range = preset.getRange()
          const isActive =
            (preset.label === 'ဒီနေ့' && viewMode === 'day' && start === today) ||
            (preset.label === 'ဒီအပတ်' && viewMode === 'week') ||
            (preset.label === 'ဒီလ' && viewMode === 'month')
          return (
            <button
              key={preset.label}
              onClick={() => router.push(navUrl(range))}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                isActive
                  ? 'bg-[#29b672] text-white'
                  : 'text-zinc-600 hover:border-[#29b672] hover:text-[#29b672] border border-zinc-200'
              }`}
            >
              {preset.label}
            </button>
          )
        })}
      </div>

      {/* ← prev */}
      <button
        onClick={() => router.push(navUrl(shiftRange(-1)))}
        className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
        aria-label="Previous"
      >
        <ChevronLeft size={18} />
      </button>

      {/* Date badge */}
      <div className="text-sm font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg px-3 py-2 shadow-sm whitespace-nowrap">
        {isSingleDay
          ? (prefix ? `${prefix} — ${formatDateLong(start)}` : formatDateLong(start))
          : `${new Date(start + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${new Date(end + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
        }
      </div>

      {/* → next */}
      <button
        onClick={() => router.push(navUrl(shiftRange(1)))}
        className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
        aria-label="Next"
      >
        <ChevronRight size={18} />
      </button>

      {/* 📅 range picker trigger */}
      <button
        data-range-picker-trigger
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          setRangeFrom(start)
          setRangeTo(end)
          setRangePickerPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right })
          setShowRangePicker(true)
        }}
        className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
        aria-label="ရက်ရွေးရန်"
        title="ရက်ရွေးရန်"
      >
        <Calendar size={18} />
      </button>
    </>
  )
}
