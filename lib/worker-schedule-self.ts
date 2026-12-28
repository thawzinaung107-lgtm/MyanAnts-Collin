import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase'
import { getMondayIsoDate, getYangonTodayIso } from '@/lib/date-helpers'
import { days, toGrid, type ScheduleRow, type Slot } from '@/app/admin/worker-schedule/schedule'

export type Availability = 'morning' | 'afternoon' | 'full_day' | 'off'
export type ScheduleEntry = { date: string; availability: Availability }
export type ScheduleDay = ScheduleEntry & { dayLabelMm: string }
const labels = ['တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ', 'တနင်္ဂနွေ']
const availabilityValues: Availability[] = ['morning', 'afternoon', 'full_day', 'off']

function datesForWeek(weekStart: string): string[] {
  const start = new Date(`${weekStart}T00:00:00Z`)
  return Array.from({ length: 7 }, (_, index) => new Date(start.getTime() + index * 86400000).toISOString().slice(0, 10))
}

export function getYangonWeekDates(weekOffset: 0 | 1 = 0, now = new Date()): { weekStart: string; weekEnd: string; dates: string[] } {
  if (weekOffset !== 0 && weekOffset !== 1) throw new Error('Invalid week offset')
  const monday = getMondayIsoDate(getYangonTodayIso(now))
  const date = new Date(`${monday}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 7 * weekOffset)
  const weekStart = date.toISOString().slice(0, 10)
  const dates = datesForWeek(weekStart)
  return { weekStart, weekEnd: dates[6], dates }
}

export function createWorkerScheduleSelf(db: SupabaseClient = supabaseAdmin, clock = () => new Date()) {
  async function rowsFor(workerId: string, weekStart: string): Promise<ScheduleRow[]> {
    const { data, error, count } = await db.from('worker_schedules')
      .select('id,worker_id,available_days,available_shifts', { count: 'exact' })
      .eq('worker_id', workerId).eq('week_start', weekStart).order('id').returns<ScheduleRow[]>()
    if (error || (count !== null && count !== data?.length)) throw new Error('အချိန်ဇယား ဖတ်မရပါ')
    return data ?? []
  }
  async function getWorkerWeeklySchedule(workerId: string, weekOffset: 0 | 1 = 0) {
    const week = getYangonWeekDates(weekOffset, clock())
    const rows = await rowsFor(workerId, week.weekStart)
    const slots = toGrid(rows)[workerId] ?? []
    const entries: ScheduleDay[] = week.dates.map((date, index) => {
      const morning = slots.includes(`${days[index]}-morning`)
      const afternoon = slots.includes(`${days[index]}-noon`)
      return { date, dayLabelMm: labels[index], availability: morning && afternoon ? 'full_day' : morning ? 'morning' : afternoon ? 'afternoon' : 'off' }
    })
    return { ...week, entries }
  }
  async function saveWorkerWeeklySchedule(workerId: string, weekStart: string, entries: ScheduleEntry[]) {
    const now = clock()
    if (typeof workerId !== 'string' || !workerId.trim() || ![getYangonWeekDates(0, now).weekStart, getYangonWeekDates(1, now).weekStart].includes(weekStart)) throw new Error('Invalid worker or week')
    const dates = datesForWeek(weekStart)
    if (!Array.isArray(entries) || entries.length !== 7 || entries.some(entry => !entry || !dates.includes(entry.date) || !availabilityValues.includes(entry.availability)) || new Set(entries.map(entry => entry.date)).size !== 7) throw new Error('Invalid schedule entries')
    const { data: worker, error: workerError } = await db.from('workers').select('id').eq('id', workerId).eq('employment_status', 'active').maybeSingle()
    if (workerError) throw new Error('Worker ဖတ်မရပါ')
    if (!worker?.id) throw new Error('Worker unavailable')
    const rows = await rowsFor(workerId, weekStart)
    const selected: Slot[] = []
    dates.forEach((date, index) => {
      const entry = entries.find(item => item.date === date)!
      if (entry.availability === 'morning' || entry.availability === 'full_day') selected.push(`${days[index]}-morning`)
      if (entry.availability === 'afternoon' || entry.availability === 'full_day') selected.push(`${days[index]}-noon`)
    })
    const shifts = ['morning', 'noon'] as const
    const updates = Array.from({ length: Math.max(shifts.length, rows.length) }, (_, index) => {
      const shift = shifts[index]
      return {
        id: rows[index]?.id ?? createHash('sha256').update(`worker-schedule/${workerId}/${weekStart}/${index}`).digest('hex').slice(0, 32),
        worker_id: workerId, week_start: weekStart, submitted_at: now.toISOString(),
        available_shifts: shift ? [shift] : [],
        available_days: shift ? days.filter(day => selected.includes(`${day}-${shift}`)) : [],
      }
    })
    const { error } = await db.from('worker_schedules').upsert(updates, { onConflict: 'id' })
    if (error) throw new Error('အချိန်ဇယား သိမ်းမရပါ')
  }
  return { getWorkerWeeklySchedule, saveWorkerWeeklySchedule }
}
export const { getWorkerWeeklySchedule, saveWorkerWeeklySchedule } = createWorkerScheduleSelf()
