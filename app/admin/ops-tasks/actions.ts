'use server'

import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase'

export async function markOpsTaskDoneAction(taskId: string) {
  if (!taskId) throw new Error('Missing taskId')

  const { error } = await supabaseAdmin
    .from('ops_tasks')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
    })
    .eq('id', taskId)

  if (error) throw new Error(`Failed to complete ops task: ${error?.message}`)

  revalidatePath('/admin/ops-tasks')
}
