'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, Flame, Loader2, Pencil } from 'lucide-react'
import { formatMMK, formatDate, tierLabel } from '@/lib/admin-formatters'
import { resolveComplaintAction, setWorkerPinAdminAction, submitComplaintAction, updateWorkerAction } from '@/app/admin/actions'
import ComplaintModal from '@/app/admin/components/ComplaintModal'
import ResolveComplaintModal from '@/app/admin/components/ResolveComplaintModal'
import { useToast } from '@/app/admin/components/ToastProvider'
import type { WorkerKpiReportRow } from '@/lib/kpi-server'

type WorkerLike = {
  id: string
  name: string
  phone: string
  gender?: 'male' | 'female'
  branch: 'yangon' | 'mandalay'
  employment_type: 'part_time' | 'full_time'
  tier: 'standard' | 'vip'
  township?: string | null
  work_status: 'available' | 'on_job' | 'off'
  employment_status: 'active' | 'inactive'
  total_shifts?: number | null
  avg_rating?: number | null
  total_feedback_count?: number | null
  total_earnings?: number | null
  streak_count?: number | null
  no_show_count?: number | null
  payment_method?: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank' | null
  payment_account?: string | null
}

function WorkerStatusBadge({ worker }: { worker: WorkerLike }) {
  if (worker?.employment_status === 'inactive') {
    return <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-500 border-zinc-200">Inactive</span>
  }
  if (worker?.work_status === 'on_job') {
    return <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-blue-50 text-blue-700 border-blue-200">On Job</span>
  }
  if (worker?.work_status === 'available') {
    return <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-green-50 text-green-700 border-green-200">Available</span>
  }
  return <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-500 border-zinc-200">Off</span>
}

function TierBadge({ tier }: { tier: string }) {
  const cls = tier === 'vip' ? 'bg-purple-50 text-purple-700 border-purple-200' : 'bg-zinc-50 text-zinc-600 border-zinc-200'
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${cls}`}>{tierLabel(tier)}</span>
}

function StarRating({ value }: { value: number }) {
  const rounded = Math.round(value)
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rounded ? 'text-amber-400' : 'text-zinc-300'}>★</span>
      ))}
      <span className="text-xs text-zinc-500 ml-1">{value.toFixed(2)}</span>
    </div>
  )
}

function StatCard({ label, value, sub }: { label: string; value: React.ReactNode; sub: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 border-l-4 border-l-[#29b672] p-4">
      <p className="text-xs font-medium text-gray-400 tracking-wide">{label}</p>
      <div className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</div>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  )
}

function ShiftStatusBadge({ status }: { status: string }) {
  const cls =
    status === 'completed' ? 'bg-green-50 text-green-700 border-green-200'
      : status === 'late' ? 'bg-amber-50 text-amber-700 border-amber-200'
        : status === 'no_show' ? 'bg-red-50 text-red-700 border-red-200'
          : 'bg-zinc-50 text-zinc-500 border-zinc-200'
  return <span className={`text-xs px-2 py-0.5 rounded-full border ${cls}`}>{status}</span>
}

function ComplaintLevelBadge({ level }: { level: number }) {
  const cls = level >= 3 ? 'bg-red-50 text-red-700 border-red-200' : level === 2 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-zinc-50 text-zinc-600 border-zinc-200'
  return <span className={`text-xs px-2 py-0.5 rounded-full border ${cls}`}>Level {level}</span>
}

function EditWorkerDrawer({
  worker,
  onClose,
  onSaved,
}: {
  worker: WorkerLike
  onClose: () => void
  onSaved: (next: WorkerLike) => void
}) {
  const [form, setForm] = useState({
    name: worker?.name ?? '',
    phone: worker?.phone ?? '',
    viber_id: '',
    gender: worker?.gender ?? 'female',
    branch: worker?.branch ?? 'yangon',
    employment_type: worker?.employment_type ?? 'part_time',
    tier: worker?.tier ?? 'standard',
    township: worker?.township ?? '',
    work_status: worker?.work_status ?? 'available',
    employment_status: worker?.employment_status ?? 'active',
    payment_method: worker?.payment_method ?? 'KBZPay',
    payment_account: worker?.payment_account ?? '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await updateWorkerAction(worker?.id, {
        name: form?.name?.trim(),
        phone: form?.phone?.trim(),
        gender: form?.gender as 'male' | 'female',
        branch: form?.branch as 'yangon' | 'mandalay',
        employment_type: form?.employment_type as 'part_time' | 'full_time',
        tier: form?.tier as 'standard' | 'vip',
        township: form?.township?.trim() || null,
        work_status: form?.work_status as 'available' | 'on_job' | 'off',
        employment_status: form?.employment_status as 'active' | 'inactive',
        payment_method: form?.payment_method as 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank',
        payment_account: form?.payment_account?.trim() || null,
      })
      onSaved({
        ...worker,
        name: form.name,
        phone: form.phone,
        gender: form.gender as 'male' | 'female',
        branch: form.branch as 'yangon' | 'mandalay',
        employment_type: form.employment_type as 'part_time' | 'full_time',
        tier: form.tier as 'standard' | 'vip',
        township: form.township,
        work_status: form.work_status as 'available' | 'on_job' | 'off',
        employment_status: form.employment_status as 'active' | 'inactive',
        payment_method: form.payment_method as 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank',
        payment_account: form.payment_account || null,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} />
      <div className="fixed right-0 top-0 bottom-0 z-50 w-[400px] bg-white shadow-xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Worker ပြင်ဆင်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600">✕</button>
        </div>
        <form onSubmit={submit} className="overflow-y-auto flex-1 px-6 py-4 space-y-3">
          <input className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Name" />
          <input className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder="Phone" />
          <input className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.township} onChange={(e) => setForm((p) => ({ ...p, township: e.target.value }))} placeholder="Township" />
          <select className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.payment_method} onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value as "KBZPay" | "WavePay" | "CB Pay" | "Bank" }))}>
            <option value="KBZPay">KBZPay</option>
            <option value="WavePay">WavePay</option>
            <option value="CB Pay">CB Pay</option>
            <option value="Bank">Bank</option>
          </select>
          <input className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.payment_account} onChange={(e) => setForm((p) => ({ ...p, payment_account: e.target.value }))} placeholder="09xxxxxxxxx" />
          <select className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.tier} onChange={(e) => setForm((p) => ({ ...p, tier: e.target.value as "standard" | "vip" }))}>
            <option value="standard">Standard</option>
            <option value="vip">VIP</option>
          </select>
          <select className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.work_status} onChange={(e) => setForm((p) => ({ ...p, work_status: e.target.value as "available" | "on_job" | "off" }))}>
            <option value="available">Available</option>
            <option value="on_job">On Job</option>
            <option value="off">Off</option>
          </select>
          <select className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm" value={form.employment_status} onChange={(e) => setForm((p) => ({ ...p, employment_status: e.target.value as "active" | "inactive" }))}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
            <button type="submit" disabled={loading} className="text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60 flex items-center gap-2">
              {loading && <Loader2 size={13} className="animate-spin" />}
              သိမ်းမည်
            </button>
          </div>
        </form>
      </div>
    </>
  )
}

export default function WorkerDetailClient({
  worker,
  feedbackRows,
  shiftRows,
  complaintRows,
  recentBookings,
  openComplaints,
  kpi,
  hasPin,
}: {
  worker: WorkerLike | null
  feedbackRows: any[]
  shiftRows: any[]
  complaintRows: any[]
  recentBookings: any[]
  openComplaints: number
  kpi: WorkerKpiReportRow | null
  hasPin: boolean
}) {
  const [editOpen, setEditOpen] = useState(false)
  const [showComplaintModal, setShowComplaintModal] = useState(false)
  const [resolveTargetId, setResolveTargetId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [workerState, setWorkerState] = useState<WorkerLike | null>(worker)
  const [pinInput, setPinInput] = useState('')
  const [pinSaving, setPinSaving] = useState(false)
  const [pinError, setPinError] = useState('')
  const [pinSuccess, setPinSuccess] = useState('')
  const { showToast } = useToast()

  if (!workerState) {
    return <div className="max-w-5xl mx-auto px-6 py-10 text-sm text-zinc-500">Worker မတွေ့ပါ</div>
  }

  const avgRating = Number(workerState?.avg_rating ?? 0)
  const streak = Number(workerState?.streak_count ?? 0)
  const noShowCount = Number(workerState?.no_show_count ?? 0)

  async function saveWorkerPin() {
    setPinError('')
    setPinSuccess('')
    if (!workerState) return
    const pin = pinInput.trim()
    if (!/^\d{4,6}$/.test(pin)) {
      setPinError('PIN သည် ဂဏန်း ၄ လုံးမှ ၆ လုံးအထိ ဖြစ်ရပါမည်။')
      return
    }

    const workerId = workerState.id
    setPinSaving(true)
    try {
      await setWorkerPinAdminAction(workerId, pin)
      setPinInput('')
      setPinSuccess('PIN သိမ်းပြီးပါပြီ')
      showToast('Worker PIN သိမ်းပြီးပါပြီ', 'success')
    } catch (error) {
      setPinError(error instanceof Error ? error.message : 'PIN သိမ်း၍ မရပါ')
    } finally {
      setPinSaving(false)
    }
  }

  return (
    <>
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <Link href="/admin/workers" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800 mb-2">
              <ArrowLeft size={14} />
              Workers
            </Link>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-zinc-900">{workerState?.name ?? '—'}</h1>
              <WorkerStatusBadge worker={workerState} />
              <TierBadge tier={workerState?.tier ?? 'standard'} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="text-sm px-4 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 flex items-center gap-1.5"
            >
              <Pencil size={14} />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setShowComplaintModal(true)}
              className="text-sm px-4 py-2 rounded-lg bg-[#29b672] text-white hover:bg-[#24a062]"
            >
              Complaint တင်မည်
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Total Shifts" value={Number(workerState?.total_shifts ?? 0)} sub="Completed shifts" />
          <StatCard label="Avg Rating" value={<StarRating value={avgRating} />} sub={`${workerState?.total_feedback_count ?? 0} feedback`} />
          <StatCard label="Total Earnings" value={`${formatMMK(Number(workerState?.total_earnings ?? 0))}`} sub="All-time earnings" />
          <StatCard
            label="Streak"
            value={
              <span className="inline-flex items-center gap-1">
                {streak}
                {streak >= 5 && <Flame size={18} className="text-orange-500" />}
              </span>
            }
            sub="5+ shows fire"
          />
        </div>

        {kpi && (
          <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div><p className="text-xs text-zinc-500 uppercase tracking-wide">Live KPI Score</p><p className="text-3xl font-bold text-zinc-900">{kpi.totalScore.toFixed(2)}</p></div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700">{kpi.grade.replace('_', ' ')}</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><p className="text-xs text-zinc-400">Rating</p><p className="font-medium">{kpi.breakdown.ratingScore.toFixed(0)}/100</p></div>
              <div><p className="text-xs text-zinc-400">Punctuality</p><p className="font-medium">{kpi.breakdown.punctualityScore.toFixed(0)}/100</p></div>
              <div><p className="text-xs text-zinc-400">Completion</p><p className="font-medium">{kpi.breakdown.completionScore.toFixed(0)}/100</p></div>
              <div><p className="text-xs text-zinc-400">Complaint-free</p><p className="font-medium">{kpi.breakdown.complaintFreeScore.toFixed(0)}/100</p></div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl border border-zinc-200 px-4 py-3 text-sm text-zinc-700">
          <span className="font-medium text-zinc-900">Payment:</span>{' '}
          {workerState?.payment_method ?? '—'}{workerState?.payment_account ? ` — ${workerState.payment_account}` : ''}
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">Worker WebApp PIN</h2>
              <p className="mt-1 text-xs text-zinc-600">{hasPin ? 'PIN သတ်မှတ်ပြီး' : 'PIN မသတ်မှတ်ရသေး'}</p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${hasPin ? 'border-green-200 bg-green-50 text-green-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
              {hasPin ? 'သတ်မှတ်ပြီး' : 'လိုအပ်သည်'}
            </span>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(event) => setPinInput(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="ဂဏန်း ၄–၆ လုံး"
              aria-label="Worker WebApp PIN"
              className="min-h-[42px] flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm tracking-[0.25em] text-zinc-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="button"
              onClick={saveWorkerPin}
              disabled={pinSaving}
              className="min-h-[42px] rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pinSaving ? 'သိမ်းနေသည်…' : 'PIN သတ်မှတ် / ပြောင်းမည်'}
            </button>
          </div>
          {pinError && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{pinError}</p>}
          {pinSuccess && <p role="status" className="mt-2 text-xs font-medium text-green-700">{pinSuccess}</p>}
        </div>

        {(noShowCount > 0 || openComplaints > 0) && (
          <div className="flex items-center gap-2 flex-wrap">
            {noShowCount > 0 && (
              <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                No-show: {noShowCount} ကြိမ်
              </span>
            )}
            {openComplaints > 0 && (
              <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                Complaint: {openComplaints} ခု
              </span>
            )}
          </div>
        )}

        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-100 text-sm font-semibold text-zinc-700">Recent Feedback</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase">
                  <th className="text-left px-4 py-2">Date</th>
                  <th className="text-left px-4 py-2">Rating</th>
                  <th className="text-left px-4 py-2">Notes</th>
                  <th className="text-left px-4 py-2">Booking #</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {feedbackRows?.length ? feedbackRows.map((f) => (
                  <tr key={f?.id}>
                    <td className="px-4 py-2">{f?.created_at ? formatDate(f.created_at) : '—'}</td>
                    <td className="px-4 py-2"><StarRating value={Number(f?.rating ?? 0)} /></td>
                    <td className="px-4 py-2">{f?.comment ?? f?.notes ?? '—'}</td>
                    <td className="px-4 py-2"><span className="mr-2">{f?.order_number ?? f?.booking_id?.slice(0, 8) ?? '—'}</span><span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">{f?.source ?? 'feedback'}</span></td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-zinc-400">No feedback yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-100 text-sm font-semibold text-zinc-700">Shift History</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase">
                  <th className="text-left px-4 py-2">Date</th>
                  <th className="text-right px-4 py-2">Hours</th>
                  <th className="text-right px-4 py-2">Base</th>
                  <th className="text-right px-4 py-2">Bonus</th>
                  <th className="text-right px-4 py-2">Fines</th>
                  <th className="text-right px-4 py-2">Total</th>
                  <th className="text-left px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {shiftRows?.length ? shiftRows.map((s) => (
                  <tr key={s?.id}>
                    <td className="px-4 py-2">{s?.created_at ? formatDate(s.created_at) : '—'}</td>
                    <td className="px-4 py-2 text-right">{Number(s?.actual_hours ?? 0).toFixed(1)}</td>
                    <td className="px-4 py-2 text-right">{formatMMK(Number(s?.base_pay ?? 0))}</td>
                    <td className="px-4 py-2 text-right">{formatMMK(Number(s?.bonus ?? 0))}</td>
                    <td className="px-4 py-2 text-right">{formatMMK(Number(s?.fines ?? 0))}</td>
                    <td className="px-4 py-2 text-right font-medium">{formatMMK(Number(s?.total_earning ?? 0))}</td>
                    <td className="px-4 py-2"><ShiftStatusBadge status={s?.status ?? '—'} /></td>
                  </tr>
                )) : (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-400">No shifts yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-100 text-sm font-semibold text-zinc-700">Complaint History</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase">
                  <th className="text-left px-4 py-2">Date</th>
                  <th className="text-left px-4 py-2">Level</th>
                  <th className="text-left px-4 py-2">Description</th>
                  <th className="text-right px-4 py-2">Fine</th>
                  <th className="text-left px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {complaintRows?.length ? complaintRows.map((c) => (
                  <tr key={c?.id}>
                    <td className="px-4 py-2">{c?.created_at ? formatDate(c.created_at) : '—'}</td>
                    <td className="px-4 py-2"><ComplaintLevelBadge level={Number(c?.level ?? 1)} /></td>
                    <td className="px-4 py-2">{c?.description ?? '—'}</td>
                    <td className="px-4 py-2 text-right">{formatMMK(Number(c?.fine ?? 0))}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full border ${
                          (c?.status ?? '') === 'resolved'
                            ? 'bg-green-50 text-green-700 border-green-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {c?.status ?? 'open'}
                        </span>
                        {(c?.status === 'open' || c?.status === 'investigating') && (
                          <button
                            type="button"
                            onClick={() => setResolveTargetId(c?.id)}
                            className="text-xs px-2 py-0.5 rounded border border-zinc-300 text-zinc-700 bg-white hover:bg-zinc-50"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-400">No complaints yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {editOpen && (
        <EditWorkerDrawer
          worker={workerState}
          onClose={() => setEditOpen(false)}
          onSaved={(next) => setWorkerState(next)}
        />
      )}
      <ComplaintModal
        open={showComplaintModal}
        recentBookings={recentBookings ?? []}
        onClose={() => setShowComplaintModal(false)}
        loading={busy}
        onSubmit={async (payload) => {
          if (!workerState?.id) return
          setBusy(true)
          try {
            const res = await submitComplaintAction({
              worker_id: workerState.id,
              booking_id: payload.booking_id,
              level: payload.level,
              description: payload.description,
            })
            if (res?.level === 1) showToast('Fine 2,000 ks ဖြတ်ပြီးပါပြီ', 'info')
            if (res?.level === 2) showToast('Fine 5,000 ks + Investigation', 'info')
            if (res?.level === 3) showToast('Worker suspend လုပ်ပြီးပါပြီ', 'error')
            setShowComplaintModal(false)
          } finally {
            setBusy(false)
          }
        }}
      />
      <ResolveComplaintModal
        open={!!resolveTargetId}
        canReactivate={workerState?.employment_status === 'inactive'}
        loading={busy}
        onClose={() => setResolveTargetId(null)}
        onSubmit={async (payload) => {
          if (!resolveTargetId) return
          setBusy(true)
          try {
            await resolveComplaintAction({
              complaint_id: resolveTargetId,
              action_taken: payload.action_taken,
              reactivate_worker: payload.reactivate_worker,
            })
            showToast('Complaint ဖြေရှင်းပြီးပါပြီ', 'success')
            if (payload?.reactivate_worker) {
              setWorkerState((prev) => prev ? { ...prev, employment_status: 'active', work_status: 'available' } : prev)
            }
            setResolveTargetId(null)
          } finally {
            setBusy(false)
          }
        }}
      />
    </>
  )
}
