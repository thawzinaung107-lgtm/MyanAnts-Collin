import { redirect } from 'next/navigation'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import LoginClient from './LoginClient'

export default async function WorkerLoginPage() {
  const worker = await getAuthenticatedWorker()
  if (worker) redirect('/worker')
  return <LoginClient />
}
