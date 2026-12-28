'use client'
import Link from 'next/link'
import { useState, useTransition } from 'react'
import type { Job } from '@/lib/worker-jobs'
import { respondToJobOfferAction } from '@/app/worker/actions'

export default function WorkerJobsClient({ jobs }: { jobs: { offers: Job[]; todayAndUpcoming: Job[]; recentCompleted: Job[] } }) {
  const [reason, setReason] = useState('အချိန်မအားပါ')
  const [message, setMessage] = useState('')
  const [pending, start] = useTransition()
  function respond(id: string, decision: 'accept' | 'decline') { start(async () => { const result = await respondToJobOfferAction(id, decision, reason); setMessage(result.ok ? 'သိမ်းဆည်းပြီးပါပြီ။' : result.error ?? '') }) }
  function card(job: Job) { const b = job.bookings; return <Link href={`/worker/jobs/${job.id}`} className="block min-h-[48px] rounded-xl border border-zinc-300 bg-white p-4"><strong>{b?.service_date} · {b?.shift}</strong><p>{b?.services?.name} · {b?.customers?.township}</p><p className="text-sm text-zinc-600">{job.assignment_status}</p></Link> }
  return <div className="space-y-6 text-zinc-950">{message && <p role="status">{message}</p>}<section><h2 className="mb-3 text-xl font-bold">အလုပ်ကမ်းလှမ်းချက်အသစ်</h2><div className="space-y-3">{jobs.offers.length === 0 && <p>အလုပ်အသစ် မရှိသေးပါ။</p>}{jobs.offers.map(job => <div key={job.id} className="space-y-2 rounded-xl border border-green-300 bg-green-50 p-4">{card(job)}<label className="block">ငြင်းဆိုရသည့်အကြောင်းရင်း<select value={reason} onChange={e => setReason(e.target.value)} className="block min-h-[48px] w-full rounded-lg border bg-white p-2"><option>အချိန်မအားပါ</option><option>နေမကောင်းပါ</option><option>ခရီးဝေးပါ</option><option>အခြား</option></select></label><div className="grid grid-cols-2 gap-2"><button disabled={pending} onClick={() => respond(job.id,'accept')} className="min-h-[48px] rounded-lg bg-green-700 font-bold text-white">လက်ခံမည်</button><button disabled={pending} onClick={() => respond(job.id,'decline')} className="min-h-[48px] rounded-lg bg-red-700 font-bold text-white">ငြင်းမည်</button></div></div>)}</div></section><section><h2 className="mb-3 text-xl font-bold">ယနေ့နှင့် လာမည့်အလုပ်များ</h2><div className="space-y-2">{jobs.todayAndUpcoming.length === 0 && <p>အလုပ် မရှိသေးပါ။</p>}{jobs.todayAndUpcoming.map(job => <div key={job.id}>{card(job)}</div>)}</div></section><section><h2 className="mb-3 text-lg font-bold">မကြာသေးမီက ပြီးစီးသောအလုပ်များ</h2><div className="space-y-2">{jobs.recentCompleted.map(job => <div key={job.id}>{card(job)}</div>)}</div></section></div>
}
