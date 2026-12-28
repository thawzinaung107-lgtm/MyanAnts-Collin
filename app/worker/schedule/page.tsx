import { redirect } from 'next/navigation'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import { getWorkerWeeklySchedule } from '@/lib/worker-schedule-self'
import WorkerNav from '@/app/worker/components/WorkerNav'
import ScheduleClient from '@/app/worker/schedule/ScheduleClient'

export default async function SchedulePage() {
  const worker = await getAuthenticatedWorker()
  if (!worker) redirect('/worker/login')
  const [current, next] = await Promise.all([getWorkerWeeklySchedule(worker.id, 0), getWorkerWeeklySchedule(worker.id, 1)])
  return <div className="min-h-screen pb-24"><header className="bg-blue-700 px-5 py-7 text-white"><h1 className="text-2xl font-bold">အချိန်ဇယား</h1><p className="mt-2">{worker.name}</p></header><main className="p-4"><ScheduleClient current={current} next={next} /></main><WorkerNav active="schedule" /></div>
}
