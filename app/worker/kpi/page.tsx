import { redirect } from 'next/navigation'
import { getAuthenticatedWorker } from '@/lib/worker-auth'
import { getWorkerSelfKpiAndEarnings } from '@/lib/worker-kpi-self'
import type { KpiPeriod } from '@/lib/kpi-server'
import WorkerNav from '@/app/worker/components/WorkerNav'
import WorkerKpiClient from '@/app/worker/kpi/WorkerKpiClient'

export default async function WorkerKpiPage({ searchParams }: { searchParams: { period?: string } }) {
  const worker = await getAuthenticatedWorker()
  if (!worker) redirect('/worker/login')
  const period: KpiPeriod = searchParams.period === 'last_month' || searchParams.period === 'all_time' ? searchParams.period : 'this_month'
  const result = await getWorkerSelfKpiAndEarnings(worker.id, period)
  return <div className="min-h-screen pb-24"><header className="bg-blue-700 px-5 py-7 text-white"><h1 className="text-2xl font-bold">KPI &amp; ဝင်ငွေ</h1><p className="mt-2">{worker.name}</p></header><main className="p-4"><WorkerKpiClient period={period} result={result} /></main><WorkerNav active="kpi" /></div>
}
