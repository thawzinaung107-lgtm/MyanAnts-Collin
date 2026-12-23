import { supabaseRead } from '@/lib/supabase'
import OpsTasksClient from './OpsTasksClient'
import type { OpsTask } from '@/types/messaging'

export const dynamic = 'force-dynamic'

export default async function OpsTasksPage() {
  const { data, error } = await supabaseRead
    .from('ops_tasks')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[OpsTasksPage] fetch error:', error?.message)
  }

  const tasks = (data ?? []) as OpsTask[]

  return <OpsTasksClient tasks={tasks} />
}
