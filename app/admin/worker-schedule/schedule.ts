import { addDays } from '@/lib/telegram-fallback'
import type { Shift, Worker, WorkerSchedule } from '@/types/database'

export const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export const shifts = ['morning', 'noon'] as const
export type Slot = `${typeof days[number]}-${Shift}`
export type Grid = Record<string, Slot[]>
export type ScheduleWorker = Pick<Worker, 'id' | 'name' | 'tier' | 'township' | 'employment_status'>
export type ScheduleRow = Pick<WorkerSchedule, 'id' | 'worker_id' | 'available_days' | 'available_shifts'>
export type Assignment = {
  workerId: string
  number: string
  date: string
  shift: Shift | 'full_day'
}

export function validDate(date: string) {
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false
  const d = new Date(date)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date
}

export function monday(date: string) {
  return addDays(date, -((new Date(date).getUTCDay() + 6) % 7))
}

const slots = days.flatMap(day => shifts.map(shift => `${day}-${shift}` as const))

export function validSlots(value: unknown): value is Slot[] {
  return Array.isArray(value) && value.length <= slots.length &&
    new Set(value).size === value.length && value.every(slot => slots.includes(slot))
}

export function sameSlots(a: Slot[], b: Slot[]) {
  return a.length === b.length && a.every(slot => b.includes(slot))
}

// A legacy row represents every combination of its days and shifts.
export function toGrid(rows: ScheduleRow[]): Grid {
  const grid: Grid = {}
  for (const row of rows) {
    if (!row?.worker_id) continue
    const selected = grid[row.worker_id] ??= []
    for (const day of days) {
      if (!row?.available_days?.includes(day)) continue
      for (const shift of shifts) {
        const slot: Slot = `${day}-${shift}`
        if (row?.available_shifts?.includes(shift) && !selected.includes(slot)) selected.push(slot)
      }
    }
  }
  return grid
}

export function conflicts(start: string, assignments: Assignment[], grid: Grid) {
  const dates = days.map((_, i) => addDays(start, i))
  return assignments.filter(({ workerId, date, shift }) => {
    const day = days[dates.indexOf(date)]
    return day && shifts.some(s => (shift === 'full_day' || shift === s) &&
      !grid[workerId]?.includes(`${day}-${s}`))
  })
}
