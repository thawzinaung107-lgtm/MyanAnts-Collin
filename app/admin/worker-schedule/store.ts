import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays } from '@/lib/telegram-fallback'
import {
  days, shifts, toGrid, sameSlots, validSlots,
  type Assignment, type ScheduleRow, type ScheduleWorker, type Slot,
} from './schedule'

export type Change = { workerId: string; before: Slot[]; after: Slot[] }

export async function readRows(db: SupabaseClient, start: string) {
  const { data, error, count } = await db.from('worker_schedules')
    .select('id, worker_id, available_days, available_shifts', { count: 'exact' })
    .eq('week_start', start).order('id').returns<ScheduleRow[]>()
  if (error || (count !== null && count !== data?.length)) throw new Error('Schedule ဖတ်မရပါ')
  return data ?? []
}

export async function readWorkers(db: SupabaseClient) {
  const { data, error, count } = await db.from('workers')
    .select('id, name, tier, township, employment_status', { count: 'exact' })
    .order('employment_status').order('name').returns<ScheduleWorker[]>()
  if (error || (count !== null && count !== data?.length)) throw new Error('Worker စာရင်း ဖတ်မရပါ')
  return data ?? []
}

export async function readAssignments(db: SupabaseClient, start: string): Promise<Assignment[]> {
  const { data, error, count } = await db.from('booking_assignments')
    .select('worker_id, booking:bookings!inner(booking_number, service_date, shift, status)', { count: 'exact' })
    .in('assignment_status', ['offered', 'accepted'])
    .gte('booking.service_date', start).lte('booking.service_date', addDays(start, 6))
    .not('booking.status', 'in', '(completed,cancelled)')
  if (error || (count !== null && count !== data?.length)) throw new Error('Booking စာရင်း ဖတ်မရပါ')
  return (data ?? []).flatMap(row => {
    const booking = Array.isArray(row?.booking) ? row?.booking?.[0] : row?.booking
    if (!row?.worker_id || !booking?.service_date) return []
    return [{
      workerId: row.worker_id, number: booking?.booking_number,
      date: booking.service_date, shift: booking?.shift,
    }]
  })
}

// Only id is unique. Stable IDs let simultaneous first saves target the same rows.
function newRowId(workerId: string, start: string, index: number) {
  return createHash('sha256').update(`worker-schedule/${workerId}/${start}/${index}`)
    .digest('hex').slice(0, 32)
}

export async function saveWeek(db: SupabaseClient, start: string, changes: Change[]) {
  if (!Array.isArray(changes) || !changes.length ||
    changes.some(c => !c?.workerId || !validSlots(c.before) || !validSlots(c.after)) ||
    new Set(changes.map(c => c.workerId)).size !== changes.length) {
    return { error: 'အချိန်ဇယားကို ပြန်စစ်ပါ' } as const
  }
  const [workers, rows, assignments] = await Promise.all([
    readWorkers(db), readRows(db, start), readAssignments(db, start),
  ])
  const saved = toGrid(rows)
  for (const { workerId, before, after } of changes) {
    const current = saved[workerId] ?? []
    if (!workers.some(w => w?.id === workerId) ||
      (!sameSlots(current, before) && !sameSlots(current, after))) {
      return { error: 'စာရင်း ပြောင်းသွားပါပြီ။ စာမျက်နှာ ပြန်ဖွင့်ပြီး စစ်ပေးပါ။' } as const
    }
  }

  // One batch upsert keeps the entire edit atomic. Reuse legacy rows and clear
  // surplus ones in the same statement, including when the last slot is removed.
  const submitted_at = new Date().toISOString()
  const updates = changes.flatMap(({ workerId, after }) => {
    const existing = rows.filter(row => row?.worker_id === workerId)
    return Array.from({ length: Math.max(shifts.length, existing.length) }, (_, i) => {
      const shift = shifts[i]
      return {
        id: existing[i]?.id ?? newRowId(workerId, start, i),
        worker_id: workerId, week_start: start, submitted_at,
        available_shifts: shift ? [shift] : [],
        available_days: shift ? days.filter(day => after.includes(`${day}-${shift}`)) : [],
      }
    })
  })
  const { error } = await db.from('worker_schedules').upsert(updates, { onConflict: 'id' })
  if (error) throw new Error('အချိန်ဇယား သိမ်းမရပါ')
  for (const { workerId, after } of changes) saved[workerId] = after
  return { workers, saved, assignments } as const
}
