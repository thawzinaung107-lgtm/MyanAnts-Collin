'use server'

import { revalidatePath } from 'next/cache'
import { createServerClient } from '@/lib/supabase-auth'
import { countAvailableWorkers } from '@/lib/booking-engine'
import { addDays } from '@/lib/telegram-fallback'
import type { Shift } from '@/types/database'
import { monday, shifts, toGrid, validDate } from './schedule'
import { readRows, saveWeek, type Change } from './store'

export async function previousSchedule(start: string) {
  if (!validDate(start) || monday(start) !== start) throw new Error('Invalid week')
  return toGrid(await readRows(await createServerClient(), addDays(start, -7)))
}

export async function saveSchedule(start: string, changes: Change[]) {
  if (!validDate(start) || monday(start) !== start) throw new Error('Invalid week')
  const result = await saveWeek(await createServerClient(), start, changes)
  if (!result.error) revalidatePath('/admin/worker-schedule')
  return result
}

export async function availability(date: string, shift: Shift) {
  if (!validDate(date) || !shifts.includes(shift)) throw new Error('Invalid slot')
  const db = await createServerClient()
  const { data, error } = await db.auth.getUser()
  if (error || !data?.user) throw new Error('Session expired')
  const [standard, vip] = await Promise.all([
    countAvailableWorkers(date, shift, 'standard'),
    countAvailableWorkers(date, shift, 'vip'),
  ])
  return { standard, vip }
}
