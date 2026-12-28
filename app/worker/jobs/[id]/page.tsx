import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import { getWorkerJobDetail } from '@/lib/worker-jobs'
import JobDetailClient from '@/app/worker/jobs/[id]/JobDetailClient'

export default async function JobDetailPage({ params }: { params: { id: string } }) {
  const worker = await getAuthenticatedWorker()
  if (!worker) redirect('/worker/login')
  const job = await getWorkerJobDetail(worker.id, params.id)
  if (!job?.bookings) notFound()
  return <div className="space-y-4 p-5 text-zinc-950"><Link className="inline-flex min-h-[48px] items-center text-blue-700" href="/worker">← အလုပ်များ</Link><JobDetailClient job={job} /></div>
}
