import { createServerClient } from '@/lib/supabase-auth'
import { yangonToday } from '@/lib/telegram-fallback'
import { monday, toGrid, validDate } from './schedule'
import { readAssignments, readRows, readWorkers } from './store'
import ScheduleClient from './ScheduleClient'

export const dynamic = 'force-dynamic'

export default async function WorkerSchedulePage({ searchParams }: { searchParams: { date?: string } }) {
  const today = yangonToday()
  const date = searchParams.date && validDate(searchParams.date) ? searchParams.date : today
  const start = monday(date)
  const db = await createServerClient()
  const [workers, rows, assignments] = await Promise.all([
    readWorkers(db), readRows(db, start), readAssignments(db, start),
  ])
  return (
    <ScheduleClient key={start} today={today} initialDate={date} start={start}
      initial={{ workers, saved: toGrid(rows), assignments }} />
  )
}
