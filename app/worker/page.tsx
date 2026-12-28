import { redirect } from 'next/navigation'
import InstallAppBanner from './components/InstallAppBanner'
import { workerLogoutAction } from './actions'
import { getAuthenticatedWorker } from '@/lib/worker-auth'

function branchLabel(branch: string) {
  return branch === 'mandalay' ? 'Mandalay' : 'Yangon'
}

function tierLabel(tier: string) {
  return tier === 'vip' ? 'VIP' : 'Standard'
}

export default async function WorkerHomePage() {
  const worker = await getAuthenticatedWorker()
  if (!worker) redirect('/worker/login')

  return (
    <div className="min-h-screen pb-24">
      <header className="bg-blue-700 px-5 pb-6 pt-8 text-white">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-blue-100">မင်္ဂလာပါ</p>
            <h1 className="mt-1 text-2xl font-bold">{worker.name}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-white/15 px-3 py-1">{branchLabel(worker.branch)}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">{tierLabel(worker.tier)}</span>
            </div>
          </div>
          <form action={workerLogoutAction}>
            <button type="submit" className="min-h-[48px] rounded-xl border border-white/40 px-3 text-sm font-semibold text-white active:bg-white/10">ထွက်မည်</button>
          </form>
        </div>
      </header>

      <div className="space-y-5 px-5 py-5">
        <InstallAppBanner />
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <p className="text-lg font-bold text-zinc-950">Assign ကျထားသော အလုပ်များ</p>
          <p className="mt-3 text-sm leading-6 text-zinc-600">အလုပ်စာရင်းကို Phase 2 တွင် ချိတ်ဆက်မည်။ လက်ရှိတွင် ဝင်ရောက်ထားသော အကောင့်အခြေအနေကိုသာ ပြသထားပါသည်။</p>
          <div className="mt-5 rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">Phase 1 — PIN login အောင်မြင်ပါသည်</div>
        </section>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-zinc-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] backdrop-blur" aria-label="Worker navigation">
        <div className="grid grid-cols-3 gap-1 text-center text-xs font-semibold text-zinc-600">
          <div className="min-h-[48px] rounded-lg bg-blue-50 px-1 py-3 text-blue-700">အလုပ်များ</div>
          <div className="min-h-[48px] px-1 py-3">အချိန်ဇယား</div>
          <div className="min-h-[48px] px-1 py-3">KPI &amp; ဝင်ငွေ</div>
        </div>
      </nav>
    </div>
  )
}
