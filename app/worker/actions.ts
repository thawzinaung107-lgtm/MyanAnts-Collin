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
