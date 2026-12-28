'use client'
import { useState, useTransition } from 'react'
import { saveWorkerScheduleAction } from '@/app/worker/actions'
import type { Availability, ScheduleDay } from '@/lib/worker-schedule-self'

type Week = { weekStart: string; weekEnd: string; entries: ScheduleDay[] }
const options: { value: Availability; label: string }[] = [
  { value: 'morning', label: 'မနက်' }, { value: 'afternoon', label: 'နေ့လယ်' },
  { value: 'full_day', label: 'တစ်နေ့လုံး' }, { value: 'off', label: 'နားရက်' },
]
export default function ScheduleClient({ current, next }: { current: Week; next: Week }) {
  const [weeks, setWeeks] = useState([current, next])
  const [active, setActive] = useState(0)
  const [message, setMessage] = useState('')
  const [pending, start] = useTransition()
  const week = weeks[active]
  function select(index: number, availability: Availability) {
    setMessage('')
    setWeeks(previous => previous.map((item, weekIndex) => weekIndex === active ? { ...item, entries: item.entries.map((entry, dayIndex) => dayIndex === index ? { ...entry, availability } : entry) } : item))
  }
  function save() {
    const target = week
    start(async () => {
      const result = await saveWorkerScheduleAction(target.weekStart, target.entries.map(({ date, availability }) => ({ date, availability })))
      setMessage(result.ok ? 'အချိန်ဇယား သိမ်းဆည်းပြီးပါပြီ။' : result.error ?? '')
    })
  }
  return <div className="space-y-4 text-zinc-950"><div className="grid grid-cols-2 gap-2">{['ဒီအပတ်', 'နောက်အပတ်'].map((label, index) => <button key={label} type="button" disabled={pending} onClick={() => { setActive(index); setMessage('') }} aria-pressed={active === index} className={`min-h-[44px] rounded-lg border font-bold ${active === index ? 'border-blue-700 bg-blue-700 text-white' : 'border-zinc-400 bg-white text-zinc-900'}`}>{label}</button>)}</div><p className="text-center font-medium">{week.weekStart} — {week.weekEnd}</p><div className="space-y-3">{week.entries.map((entry, index) => <section key={entry.date} className="rounded-xl border border-zinc-300 bg-white p-3"><h2 className="mb-2 font-bold">{entry.dayLabelMm} · {entry.date}</h2><div className="grid grid-cols-2 gap-2">{options.map(option => <button key={option.value} type="button" disabled={pending} aria-pressed={entry.availability === option.value} onClick={() => select(index, option.value)} className={`min-h-[44px] rounded-full border px-2 font-semibold ${entry.availability === option.value ? 'border-blue-700 bg-blue-700 text-white' : 'border-zinc-400 bg-white text-zinc-900'}`}>{option.label}</button>)}</div></section>)}</div><button type="button" disabled={pending} onClick={save} className="min-h-[48px] w-full rounded-xl bg-green-700 p-3 font-bold text-white disabled:bg-zinc-500">အချိန်ဇယား သိမ်းမည်</button><p role="status" aria-live="polite" className="min-h-6 font-medium">{message}</p></div>
}
