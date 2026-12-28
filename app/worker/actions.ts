'use server'

import { redirect } from 'next/navigation'
import {
  authenticateWorkerByPhonePin,
  clearWorkerSessionCookie,
  setWorkerSessionCookie,
} from '@/lib/worker-auth'

export async function workerLoginAction(phone: string, pin: string): Promise<{ ok: boolean; error?: string }> {
  const result = await authenticateWorkerByPhonePin(phone, pin)
  if (!result.ok) return result

  await setWorkerSessionCookie(result.worker.id)
  return { ok: true }
}

export async function workerLogoutAction(): Promise<never> {
  await clearWorkerSessionCookie()
  redirect('/worker/login')
}

import { revalidatePath } from 'next/cache'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import { respondToJobOffer, updateJobExecutionStep, reportWorkerIssue } from '@/lib/worker-jobs'

function refreshJob(id: string) {
  for (const path of ['/worker', `/worker/jobs/${id}`, '/admin', '/admin/assignments', '/admin/ops-tasks']) revalidatePath(path)
}

export async function respondToJobOfferAction(assignmentId: string, decision: 'accept' | 'decline', reason?: string) {
  const worker = await getAuthenticatedWorker()
  if (!worker) return { ok: false, error: 'Unauthorized' }
  try { await respondToJobOffer(worker.id, assignmentId, decision, reason); refreshJob(assignmentId); return { ok: true } }
  catch { return { ok: false, error: 'အလုပ်အခြေအနေ ပြောင်းလဲမရပါ။ ပြန်စမ်းပါ။' } }
}
export async function updateJobStepAction(assignmentId: string, step: 'on_the_way' | 'check_in' | 'complete') {
  const worker = await getAuthenticatedWorker()
  if (!worker) return { ok: false, error: 'Unauthorized' }
  try { await updateJobExecutionStep(worker.id, assignmentId, step); refreshJob(assignmentId); return { ok: true } }
  catch { refreshJob(assignmentId); return { ok: false, error: 'အခြေအနေ သိမ်းမရပါ။ Admin ထံ ဆက်သွယ်ပါ။' } }
}
export async function reportWorkerIssueAction(assignmentId: string, category: 'late' | 'customer_unreachable' | 'missing_supplies' | 'other', note?: string) {
  const worker = await getAuthenticatedWorker()
  if (!worker) return { ok: false, error: 'Unauthorized' }
  try { await reportWorkerIssue(worker.id, assignmentId, category, note); refreshJob(assignmentId); return { ok: true } }
  catch { return { ok: false, error: 'အကြောင်းကြားမရပါ။ ပြန်စမ်းပါ။' } }
}

import { saveWorkerWeeklySchedule, type ScheduleEntry } from '@/lib/worker-schedule-self'

export async function saveWorkerScheduleAction(weekStart: string, entries: ScheduleEntry[]) {
  const worker = await getAuthenticatedWorker()
  if (!worker) return { ok: false, error: 'Unauthorized' }
  try {
    await saveWorkerWeeklySchedule(worker.id, weekStart, entries)
    revalidatePath('/worker/schedule')
    revalidatePath('/admin/worker-schedule')
    return { ok: true }
  } catch {
    return { ok: false, error: 'အချိန်ဇယား သိမ်းမရပါ။ ရက်နှင့် အချက်အလက်များကို စစ်ပြီး ပြန်စမ်းပါ။' }
  }
}
