import Link from 'next/link'

export default function WorkerNav({ active }: { active: 'jobs' | 'schedule' | 'kpi' }) {
  return <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-zinc-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] backdrop-blur" aria-label="Worker navigation">
    <div className="grid grid-cols-3 gap-1 text-center text-xs font-semibold text-zinc-600">
      <Link href="/worker" aria-current={active === 'jobs' ? 'page' : undefined} className={`min-h-[48px] rounded-lg px-1 py-3 ${active === 'jobs' ? 'bg-blue-50 text-blue-700' : ''}`}>အလုပ်များ</Link>
      <Link href="/worker/schedule" aria-current={active === 'schedule' ? 'page' : undefined} className={`min-h-[48px] rounded-lg px-1 py-3 ${active === 'schedule' ? 'bg-blue-50 text-blue-700' : ''}`}>အချိန်ဇယား</Link>
      <Link href="/worker/kpi" aria-current={active === 'kpi' ? 'page' : undefined} className={`min-h-[48px] rounded-lg px-1 py-3 ${active === 'kpi' ? 'bg-blue-50 text-blue-700' : ''}`}>KPI &amp; ဝင်ငွေ</Link>
    </div>
  </nav>
}
