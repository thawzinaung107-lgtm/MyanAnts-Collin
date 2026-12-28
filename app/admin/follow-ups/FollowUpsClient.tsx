'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DEFAULT_FOLLOWUP_SETTINGS, DORMANT_FREQUENCY_PRESETS, POST_SERVICE_TEMPLATE_VARS, DORMANT_TEMPLATE_VARS, renderFollowupTemplate, validateFollowupSettings, type FollowupSettings } from '@/lib/followup-engine'
import { previewDueFollowupsAction, runDueFollowupsAction, saveFollowupSettingsAction } from './actions'

type Log = { id: string; sent_at: string; followup_type: string; channel_used: string; status: string; attempt_number: number; message_preview: string | null; customers: { name: string | null; phone: string | null } | null; bookings: { booking_number: string | null } | null }
type Preview = Extract<Awaited<ReturnType<typeof previewDueFollowupsAction>>, { ok: true }>['result']
const inputClass = 'w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-green-300'
const card = 'bg-white border border-zinc-200 rounded-xl shadow-sm p-5 space-y-4'
const button = 'rounded-lg px-4 py-2 text-sm font-medium bg-green-700 text-white hover:bg-green-800 disabled:opacity-50'

export default function FollowUpsClient({ initialSettings, tableReady, logs }: { initialSettings: FollowupSettings; tableReady: boolean; logs: Log[] }) {
  const router = useRouter()
  const [settings, setSettings] = useState<FollowupSettings>(initialSettings ?? DEFAULT_FOLLOWUP_SETTINGS)
  const [tab, setTab] = useState<'settings' | 'history'>('settings')
  const [filter, setFilter] = useState<'all' | 'post_service' | 'dormant'>('all')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const postTemplateRef = useRef<HTMLTextAreaElement>(null)
  const dormantTemplateRef = useRef<HTMLTextAreaElement>(null)

  function update<K extends keyof FollowupSettings>(key: K, value: FollowupSettings[K]) { setSettings(prev => ({ ...prev, [key]: value })); setNotice(''); setError('') }
  function insertVariable(key: 'post_service_template' | 'dormant_template', name: string) {
    const textarea = key === 'post_service_template' ? postTemplateRef.current : dormantTemplateRef.current
    const value = settings[key]
    const start = textarea?.selectionStart ?? value.length
    const end = textarea?.selectionEnd ?? value.length
    const token = `{{${name}}}`
    update(key, value.slice(0, start) + token + value.slice(end))
    requestAnimationFrame(() => { textarea?.focus(); textarea?.setSelectionRange(start + token.length, start + token.length) })
  }
  function variableChips(key: 'post_service_template' | 'dormant_template', vars: readonly string[]) {
    return <div className="flex flex-wrap gap-2" aria-label="Template variables">{vars.map(name => <button type="button" key={name} onClick={() => insertVariable(key, name)} className="rounded-full border border-green-300 bg-green-50 px-3 py-1 text-xs text-green-800 hover:bg-green-100">{`{{${name}}}`}</button>)}</div>
  }
  function numeric(key: keyof FollowupSettings, label: string, min: number, max: number, step = 1) {
    return <label className="block text-sm text-zinc-700 space-y-1"><span>{label}</span><input aria-label={label} type="number" min={min} max={max} step={step} value={Number.isNaN(settings[key]) ? '' : String(settings[key])} onChange={event => update(key, event.target.value === '' ? NaN : Number(event.target.value))} className={inputClass} /></label>
  }
  async function save() {
    const validation = validateFollowupSettings(settings)
    if (!validation.valid) { setError(validation.errors.join(' · ')); return }
    setBusy(true); setError(''); setNotice('')
    try { const result = await saveFollowupSettingsAction(settings); if (!result.ok) throw new Error(result.error); setSettings(result.settings); setNotice('Settings သိမ်းဆည်းပြီးပါပြီ။'); router.refresh() }
    catch (e) { setError(e instanceof Error ? e.message : 'Settings သိမ်းမရပါ') } finally { setBusy(false) }
  }
  async function run(dryRun: boolean) {
    setBusy(true); setError(''); setNotice(''); setConfirm(false)
    try {
      if (dryRun) { const result = await previewDueFollowupsAction(); if (!result.ok) throw new Error(result.error); setPreview(result.result) }
      else { const result = await runDueFollowupsAction(); if (!result.ok) throw new Error(result.error); setPreview(null); setNotice(result.result.skippedQuietHours ? 'Quiet hours ဖြစ်နေသောကြောင့် မပို့ခဲ့ပါ။' : `ပြီးပါပြီ။ Post-service ${result.result.postService.dueCount}၊ dormant ${result.result.dormant.dueCount}။`); router.refresh() }
    } catch (e) { setError(e instanceof Error ? e.message : 'လုပ်ဆောင်မှု မအောင်မြင်ပါ') } finally { setBusy(false) }
  }
  const filtered = logs.filter(log => filter === 'all' || log.followup_type === filter)
  const stats = [['Total Logged', logs.length], ['Sent Direct', logs.filter(log => log.status === 'sent').length], ['Ops Tasks Queued', logs.filter(log => log.status === 'queued_ops').length], ['Failed', logs.filter(log => log.status === 'failed').length]] as const

  return <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <header><h1 className="text-xl font-bold text-zinc-800">Customer Follow-Ups</h1><p className="text-sm text-zinc-500 mt-1">ဝန်ဆောင်မှုပြီးနောက်နှင့် customer အဟောင်းများအတွက် ဆက်သွယ်မှု စီမံရန်</p></header>
    {!tableReady && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Follow-up migration မအသုံးပြုရသေးပါ။ မူလ settings များကို ကြည့်ရှုနိုင်ပြီး ပြင်ဆင်ခြင်းနှင့် run လုပ်ခြင်းကို ပိတ်ထားပါသည်။</div>}
    <div className="flex gap-2 border-b border-zinc-200" role="tablist" aria-label="Follow-up sections">
      {([['settings', 'Protocol Settings'], ['history', 'Queue, Dry-Run & History']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`px-4 py-3 text-sm font-medium border-b-2 ${tab === id ? 'border-green-700 text-green-700' : 'border-transparent text-zinc-500'}`}>{label}</button>)}
    </div>
    {error && <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{error}</div>}
    {notice && <div role="status" className="rounded-lg bg-green-50 border border-green-200 text-green-700 p-3 text-sm">{notice}</div>}
    {tab === 'settings' ? <fieldset disabled={!tableReady || busy} className="space-y-5 disabled:opacity-75">
      <section className={card}>
        <div className="flex justify-between items-center"><h2 className="font-semibold text-zinc-800">Post-Service Follow-Up</h2><label className="flex gap-2 text-sm"><input type="checkbox" checked={settings.post_service_enabled} onChange={e => update('post_service_enabled', e.target.checked)} /> {settings.post_service_enabled ? 'ON' : 'OFF'}</label></div>
        {numeric('post_service_delay_hours', 'Delay after service ends (hours)', 0, 168, 0.01)}
        <label className="block text-sm text-zinc-700">Message template<textarea ref={postTemplateRef} rows={4} value={settings.post_service_template} onChange={e => update('post_service_template', e.target.value)} className={`${inputClass} mt-1`} /></label>
        {variableChips('post_service_template', POST_SERVICE_TEMPLATE_VARS.filter(name => name !== 'service_name'))}
        <div className="rounded-lg bg-green-50 p-4 text-sm text-zinc-700 whitespace-pre-wrap"><p className="text-xs font-semibold text-green-800 mb-2">Live preview</p>{renderFollowupTemplate(settings.post_service_template, { customer_name: 'မမ', service_type: '3hr Standard Cleaning', service_name: '3hr Standard Cleaning', service_date: '28 Dec 2026', booking_number: 'MA-20261228-001', shift: 'မနက်ပိုင်း', review_url: 'https://example.com/r/example' })}</div>
      </section>
      <section className={card}>
        <div className="flex justify-between items-center"><h2 className="font-semibold text-zinc-800">Old Customer Cold Follow-Up</h2><label className="flex gap-2 text-sm"><input type="checkbox" checked={settings.dormant_enabled} onChange={e => update('dormant_enabled', e.target.checked)} /> {settings.dormant_enabled ? 'ON' : 'OFF'}</label></div>
        <div className="grid sm:grid-cols-2 gap-4">{numeric('dormant_inactivity_days', 'Days without booking (inactivity threshold)', 1, 365)}{numeric('dormant_frequency_days', 'Frequency (days)', 1, 365)}</div>
        <div className="flex flex-wrap gap-2">{DORMANT_FREQUENCY_PRESETS.map(value => <button type="button" key={value} onClick={() => update('dormant_frequency_days', value)} className={`rounded-full border px-3 py-1 text-xs ${settings.dormant_frequency_days === value ? 'bg-green-100 border-green-500 text-green-800' : 'border-zinc-300 text-zinc-600'}`}>{value} ရက်</button>)}</div>
        <div className="grid sm:grid-cols-2 gap-4">{numeric('dormant_max_attempts', 'Max consecutive attempts', 1, 20)}{numeric('dormant_daily_cap', 'Daily cap', 1, 500)}</div>
        <label className="block text-sm text-zinc-700">Message template<textarea ref={dormantTemplateRef} rows={4} value={settings.dormant_template} onChange={e => update('dormant_template', e.target.value)} className={`${inputClass} mt-1`} /></label>
        {variableChips('dormant_template', DORMANT_TEMPLATE_VARS.filter(name => name !== 'last_service_name'))}
        <div className="rounded-lg bg-green-50 p-4 text-sm text-zinc-700 whitespace-pre-wrap"><p className="text-xs font-semibold text-green-800 mb-2">Live preview</p>{renderFollowupTemplate(settings.dormant_template, { customer_name: 'မမ', days_since_last: settings.dormant_inactivity_days, last_service_type: '3hr Standard Cleaning', last_service_name: '3hr Standard Cleaning', last_service_date: '28 Nov 2026' })}</div>
      </section>
      <section className={card}><h2 className="font-semibold text-zinc-800">Quiet Hours · Asia/Yangon</h2><div className="grid sm:grid-cols-2 gap-4">{numeric('quiet_hours_start', 'Quiet Start Hour', 0, 23)}{numeric('quiet_hours_end', 'Quiet End Hour', 0, 23)}</div><p className="text-xs text-zinc-500">Start နှင့် end တူညီပါက quiet hours ပိတ်ထားပါမည်။</p></section>
      <button type="button" onClick={save} className={button}>Settings သိမ်းမည်</button>
    </fieldset> : <div className="space-y-5">
      <div><p className="text-xs text-zinc-500 mb-2">နောက်ဆုံး log 50 ခုအတွင်း</p><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{stats.map(([label, count]) => <div key={label} className="bg-white border border-zinc-200 rounded-xl p-4"><p className="text-xs text-zinc-500">{label}</p><p className="text-2xl font-semibold mt-1">{count}</p></div>)}</div></div>
      <section className={card}><h2 className="font-semibold">Manual controls</h2><p className="text-xs text-zinc-500">သိမ်းဆည်းပြီးသော settings ကို အသုံးပြုပါသည်။ Preview သည် နေ့စဉ် cap အတွင်းရှိ candidate များကို ပြသပါသည်။</p><div className="flex flex-wrap gap-2"><button disabled={!tableReady || busy} onClick={() => run(true)} className="border border-zinc-300 rounded-lg px-4 py-2 text-sm disabled:opacity-50">Preview Due (Dry Run)</button><button disabled={!tableReady || busy} onClick={() => setConfirm(true)} className={button}>Run Due Follow-Ups Now</button></div>
        {confirm && <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2"><p className="text-sm text-amber-900">အမှန်တကယ် စာပို့ခြင်းနှင့် Ops Tasks ဖန်တီးခြင်း ပြုလုပ်ပါမည်။ အတည်ပြုပါ။</p><div className="flex gap-2"><button disabled={busy} onClick={() => run(false)} className={button}>အတည်ပြု၍ run မည်</button><button onClick={() => setConfirm(false)} className="text-sm px-3">မလုပ်တော့ပါ</button></div></div>}
        {preview && <div className="space-y-3"><h3 className="font-medium text-sm">Dry-run preview</h3>{preview.skippedQuietHours && <p className="text-sm text-amber-700">Quiet hours ဖြစ်နေသဖြင့် candidate များကို မစစ်ဆေးခဲ့ပါ။</p>}<p className="text-xs text-zinc-500">Post-Service: {preview.postService.dueCount} · Dormant: {preview.dormant.dueCount} · Daily cap ကြောင့် ရွှေ့ထားသည်: {preview.dormant.cappedCount}</p>{([...preview.postService.items.map(item => ({ ...item, type: 'Post-Service' })), ...preview.dormant.items.map(item => ({ ...item, type: 'Dormant' }))]).map((item, index) => <div key={`${item.customerId}-${item.bookingId}-${index}`} className="rounded-lg border border-zinc-200 p-3 text-sm"><p className="font-medium">{item.customerName} · {item.type} · {item.channel}</p><p className="text-zinc-600 whitespace-pre-wrap mt-2">{item.messagePreview}</p></div>)}</div>}
      </section>
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden"><div className="p-5 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Recent Follow-Up Logs</h2><div className="flex gap-1">{([['all', 'All'], ['post_service', 'Post-Service'], ['dormant', 'Dormant']] as const).map(([value, label]) => <button key={value} onClick={() => setFilter(value)} className={`text-xs rounded-lg px-3 py-2 ${filter === value ? 'bg-green-100 text-green-800' : 'text-zinc-500 hover:bg-zinc-100'}`}>{label}</button>)}</div></div>
        {filtered.length === 0 ? <p className="text-center text-sm text-zinc-500 py-10">Follow-up မှတ်တမ်း မရှိသေးပါ။</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm text-left"><thead className="bg-zinc-50 text-zinc-500 text-xs"><tr>{['Sent At', 'Customer', 'Type', 'Channel', 'Status', 'Attempt', 'Message Preview'].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{filtered.map(log => <tr key={log.id} className="border-t border-zinc-100"><td className="px-4 py-3 whitespace-nowrap">{new Date(log.sent_at).toLocaleString('en-GB', { timeZone: 'Asia/Yangon' })}</td><td className="px-4 py-3">{log.customers?.name ?? '—'}<div className="text-xs text-zinc-400">{log.customers?.phone}</div></td><td className="px-4 py-3">{log.followup_type}</td><td className="px-4 py-3">{log.channel_used}</td><td className="px-4 py-3">{log.status}</td><td className="px-4 py-3">{log.attempt_number}</td><td className="px-4 py-3 max-w-xs whitespace-pre-wrap break-words">{log.message_preview ?? '—'}</td></tr>)}</tbody></table></div>}
      </section>
    </div>}
  </main>
}
