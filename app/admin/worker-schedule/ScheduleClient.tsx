'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, Copy, Pencil, Plus, Save } from 'lucide-react'
import { tierLabel } from '@/lib/admin-formatters'
import { addDays } from '@/lib/telegram-fallback'
import type { Shift } from '@/types/database'
import { availability, previousSchedule, saveSchedule } from './actions'
import {
  conflicts, days, monday, sameSlots, shifts, validDate,
  type Assignment, type Grid, type ScheduleWorker, type Slot,
} from './schedule'

const shiftLabel = { morning: 'မနက်', noon: 'နေ့လယ်', full_day: 'တစ်နေ့လုံး' }
const control = 'inline-flex items-center justify-center gap-2 min-h-10 px-3 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-50 disabled:opacity-50'
const columns = 'grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] lg:grid-cols-[minmax(160px,2.5fr)_4rem_repeat(7,minmax(0,1fr))] items-center gap-1 sm:gap-2'

type Week = { workers: ScheduleWorker[]; saved: Grid; assignments: Assignment[] }

function Availability({ date, saved }: { date: string; saved: Grid }) {
  const [shift, setShift] = useState<Shift>('morning')
  const [counts, setCounts] = useState<{ standard: number; vip: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let current = true
    setCounts(null)
    setFailed(false)
    availability(date, shift).then(result => {
      if (current) setCounts(result)
    }).catch(() => {
      if (current) setFailed(true)
    })
    return () => { current = false }
  }, [date, shift, saved, refresh])

  return (
    <div className="flex flex-wrap items-center gap-3 bg-emerald-50 px-4 py-3 border-t border-emerald-100">
      <div className="mr-auto">
        <h2 className="font-semibold text-emerald-950">အလုပ်လက်ခံနိုင်သူ · {date}</h2>
        <p className="mt-1 text-xs text-emerald-800">သိမ်းထားသော Schedule အရ</p>
      </div>
      <select aria-label="ဆိုင်းရွေးရန်" className={control} value={shift}
        onChange={e => setShift(e.target.value as Shift)}>
        <option value="morning">မနက် (9 AM – 12 PM)</option>
        <option value="noon">နေ့လယ် (2 PM – 5 PM)</option>
      </select>
      <div aria-live="polite" className="flex items-center gap-4">
        {failed ? (
          <button className="text-red-700 underline" onClick={() => setRefresh(v => v + 1)}>မရရှိပါ။ ပြန်စစ်ရန်</button>
        ) : (
          <>
            <span>Standard <b className="ml-1 text-lg tabular-nums">{counts?.standard ?? '…'}</b></span>
            <span>VIP <b className="ml-1 text-lg tabular-nums">{counts?.vip ?? '…'}</b></span>
          </>
        )}
      </div>
    </div>
  )
}

export default function ScheduleClient({ today, initialDate, start, initial }: {
  today: string; initialDate: string; start: string; initial: Week
}) {
  const router = useRouter()
  const [pending, navigate] = useTransition()
  const [date, setDate] = useState(initialDate)
  const [week, setWeek] = useState(initial)
  const { workers, saved, assignments } = week
  const [draft, setDraft] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const locked = pending || busy
  const dates = days.map((_, i) => addDays(start, i))
  const changes = workers.flatMap(({ id }) => {
    const before = saved[id] ?? []
    const after = draft[id] ?? []
    return sameSlots(before, after) ? [] : [{ workerId: id, before, after }]
  })
  const dirty = changes.length > 0
  const warnings = conflicts(start, assignments, draft)

  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function canLeave() {
    return !dirty || window.confirm('မသိမ်းရသေးတဲ့ အပြောင်းအလဲတွေ ပယ်ဖျက်မှာ သေချာပါသလား။')
  }

  function selectDate(next: string) {
    if (!validDate(next) || locked) return
    if (monday(next) === start) setDate(next)
    else if (canLeave()) navigate(() => router.replace(`/admin/worker-schedule?date=${next}`))
  }

  function openEditor(id: string) {
    if (canLeave()) navigate(() => router.push(`/admin/workers?edit=${id}&schedule=${date}`))
  }

  function toggle(id: string, slot: Slot) {
    const selected = draft[id] ?? []
    setDraft({ ...draft, [id]: selected.includes(slot) ? selected.filter(s => s !== slot) : [...selected, slot] })
    setMessage('')
    setError('')
  }

  async function copyPrevious() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const source = await previousSchedule(start)
      if (!workers.some(w => source[w.id]?.length)) {
        setMessage('အရင်အပတ်မှာ ကူးယူရန် Schedule မရှိပါ။')
        return
      }
      if ((dirty || Object.values(saved).some(slots => slots.length)) &&
        !window.confirm('ယခုအပတ်ရဲ့ ဆိုင်းအားလုံးကို အရင်အပတ် Schedule နဲ့ အစားထိုးပါမယ်။ သိမ်းမှသာ အတည်ဖြစ်ပါမယ်။')) return
      setDraft(source)
      setMessage('အရင်အပတ် Schedule ကူးပြီးပါပြီ။ ပြန်စစ်ပြီး သိမ်းပါ။')
    } catch {
      setError('အရင်အပတ် Schedule ဖတ်မရပါ။ ထပ်ကြိုးစားပါ။')
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await saveSchedule(start, changes)
      if (result.error) {
        setError(result.error)
        return
      }
      setWeek(result)
      setDraft(result.saved)
      setMessage('Schedule သိမ်းပြီးပါပြီ။')
    } catch {
      setError('Schedule သိမ်းမရပါ။ ထပ်ကြိုးစားပါ။')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 pb-6 pt-16 text-sm text-zinc-800 sm:px-6 md:pt-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Worker Schedule</h1>
          <p className="mt-1 text-zinc-500">{start} – {dates[6]}</p>
        </div>
        <button className={control} disabled={locked} onClick={() => openEditor('new')}>
          <Plus size={16} /> Worker အသစ်
        </button>
      </header>

      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <button className={control} disabled={locked} aria-label="အရင်အပတ်" onClick={() => selectDate(addDays(date, -7))}><ChevronLeft size={16} /></button>
          <button className={control} disabled={locked} onClick={() => selectDate(today)}>ဒီအပတ်</button>
          <button className={control} disabled={locked} onClick={() => selectDate(addDays(today, 7))}>နောက်အပတ်</button>
          <button className={control} disabled={locked} aria-label="ရှေ့တစ်ပတ်" onClick={() => selectDate(addDays(date, 7))}><ChevronRight size={16} /></button>
          <input aria-label="ရက်စွဲရွေးရန်" type="date" className={control} value={date} disabled={locked}
            onChange={e => selectDate(e.target.value)} />
          <button className={control + ' sm:ml-auto'} disabled={locked || !workers.length} onClick={copyPrevious}>
            <Copy size={15} /> အရင်အပတ် Schedule ကို ကူးယူရန်
          </button>
        </div>
        <Availability date={date} saved={saved} />
      </section>

      {!workers.length ? (
        <div className="rounded-xl border bg-white py-14 text-center">
          <CalendarDays className="mx-auto mb-3 text-zinc-400" />
          Worker မရှိသေးပါ။ အပေါ်က Worker အသစ်ကို နှိပ်ပြီး ထည့်ပါ။
        </div>
      ) : (
        <>
          <p className="text-xs leading-6 text-zinc-600">
            {!Object.values(draft).some(slots => slots.length) && 'ဒီအပတ် Schedule မရှိသေးပါ။ '}
            အလုပ်ဆင်းနိုင်တဲ့ ဆိုင်းကို နှိပ်ရွေးပါ။ ✓ ရွေးထားသောဆိုင်း · ရက်ကိုနှိပ်ပြီး အရေအတွက် စစ်နိုင်ပါတယ်။
          </p>
          <section className="rounded-xl border border-zinc-200 bg-white shadow-sm">
            <div className={columns + ' sticky top-0 z-10 rounded-t-xl bg-zinc-100 p-2 sm:px-4'}>
              <span className="hidden font-semibold lg:block">Worker</span>
              <span className="text-xs text-zinc-500">ဆိုင်း</span>
              {days.map((day, i) => (
                <button key={day} disabled={locked} aria-pressed={date === dates[i]} onClick={() => selectDate(dates[i])}
                  className={`rounded-lg py-1 text-xs capitalize ${date === dates[i] ? 'bg-emerald-800 text-white' : 'hover:bg-zinc-200'}`}>
                  {day}<b className="block text-sm">{dates[i].slice(-2)}</b>
                </button>
              ))}
            </div>
            {workers.map(worker => (
              <div key={worker.id} className={columns + ' border-t p-2 sm:px-4 sm:py-3'}>
                <button className="col-span-8 mb-1 text-left lg:col-span-1 lg:row-span-2 lg:mb-0"
                  disabled={locked} onClick={() => openEditor(worker.id)} aria-label={`${worker.name} ပြင်ရန်`}>
                  <span className="break-words font-semibold hover:underline">{worker.name} <Pencil className="inline text-zinc-400" size={13} /></span>
                  <span className="ml-2 text-xs text-zinc-500 lg:ml-0 lg:block">
                    {tierLabel(worker.tier)} {worker.township && `· ${worker.township}`}
                    {worker.employment_status !== 'active' && <b className="text-amber-700"> · Inactive</b>}
                  </span>
                </button>
                {shifts.map(shift => (
                  <div className="contents" key={shift}>
                    <span className="text-xs text-zinc-600">{shiftLabel[shift]}</span>
                    {days.map((day, i) => {
                      const slot: Slot = `${day}-${shift}`
                      const on = draft[worker.id]?.includes(slot) ?? false
                      return (
                        <button key={slot} disabled={locked} aria-pressed={on}
                          aria-label={`${worker.name} ${dates[i]} ${shiftLabel[shift]}`}
                          onClick={() => toggle(worker.id, slot)}
                          className={`flex h-11 items-center justify-center rounded-md border transition-colors ${on
                            ? 'border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'border-zinc-200 text-zinc-400 hover:bg-zinc-100'}`}>
                          {on ? <Check size={18} /> : '–'}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            ))}
          </section>
          <footer className="sticky bottom-0 z-20 space-y-2 rounded-xl border bg-white p-3 shadow-lg">
            {warnings.length > 0 && (
              <div role="alert" className="max-h-28 overflow-auto rounded-lg bg-amber-50 p-2 text-xs leading-6 text-amber-900">
                <b><AlertTriangle size={14} className="mr-1 inline" /> တာဝန်ပေးထားတဲ့ Booking နဲ့ တိုက်နေပါတယ်။ ဆက်သိမ်းနိုင်ပါတယ်။</b>
                {warnings.map((a, i) => (
                  <p key={i}>{workers.find(w => w.id === a.workerId)?.name} · {a.date} · {shiftLabel[a.shift]} · {a.number}</p>
                ))}
              </div>
            )}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {message && <p role="status" className="text-emerald-800">{message}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-xs text-zinc-600">{locked ? 'ခဏစောင့်ပါ…' : dirty ? `ပြင်ထားသူ ${changes.length} ယောက်` : `Worker ${workers.length} ယောက်`}</span>
              <button className={control} disabled={!dirty || locked} onClick={() => {
                setDraft(saved)
                setMessage('')
                setError('')
              }}>ပြန်ထားရန်</button>
              <button className="flex min-h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                disabled={!dirty || locked} onClick={save}><Save size={16} /> သိမ်းရန်</button>
            </div>
          </footer>
        </>
      )}
    </div>
  )
}
