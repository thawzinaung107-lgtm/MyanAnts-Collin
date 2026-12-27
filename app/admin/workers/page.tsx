'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Users,
  Plus,
  Search,
  Trash2,
  X,
  Loader2,
  UserCheck,
  UserX,
  CheckCircle2,
  Pencil,
  ShieldOff,
  ShieldCheck,
  Copy,
} from 'lucide-react'
import {
  getWorkers,
  getWorkerAvailabilityToday,
  createWorkerAction,
  updateWorkerAction,
  deleteWorkerAction,
  toggleWorkerStatusAction,
} from '../actions'
import { tierLabel } from '@/lib/admin-formatters'
import { validDate } from '@/app/admin/worker-schedule/schedule'
import type { Worker } from '@/types/database'
import RowMenu from '../components/RowMenu'
import { KpiLeaderboard, KpiRulesEditor } from './KpiPanels'

// ── Township data ─────────────────────────────────────────────────────────────

const TOWNSHIPS: Record<'yangon' | 'mandalay', string[]> = {
  yangon: [
    'Hlaing', 'Yankin', 'Tamwe', 'Mayangon', 'Sanchaung', 'Bahan',
    'Dagon', 'Kamayut', 'Insein', 'North Okkalapa', 'South Okkalapa',
    'Thaketa', 'Mingaladon', 'Shwepyitha', 'Hlaing Tharyar',
    'North Dagon', 'South Dagon', 'East Dagon',
    'Latha', 'Pabedan', 'Kyauktada', 'Botahtaung', 'Pazundaung',
    'Mingala Taungnyunt', 'Thingangyun', 'Dawbon',
  ],
  mandalay: [
    'Chanmyathazi', 'Mahaaungmyay', 'Chanayethazan',
    'Pyigyidagun', 'Amarapura', 'Patheingyi',
  ],
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function isValidPhone(phone: string): boolean {
  return /^09\d{7,9}$/.test(phone)
}

// ── Form state ────────────────────────────────────────────────────────────────

interface WorkerForm {
  name: string
  phone: string
  viber_id: string
  gender: 'male' | 'female'
  branch: 'yangon' | 'mandalay'
  employment_type: 'part_time' | 'full_time'
  tier: 'standard' | 'vip'
  township: string
  work_status: 'available' | 'on_job' | 'off'
  employment_status: 'active' | 'inactive'
  payment_method: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank'
  payment_account: string
}

const defaultForm: WorkerForm = {
  name: '',
  phone: '',
  viber_id: '',
  gender: 'female',
  branch: 'yangon',
  employment_type: 'part_time',
  tier: 'standard',
  township: '',
  work_status: 'available',
  employment_status: 'active',
  payment_method: 'KBZPay',
  payment_account: '',
}

function workerToForm(w: Worker): WorkerForm {
  return {
    name: w.name,
    phone: w.phone,
    viber_id: w?.viber_id ?? '',
    gender: w.gender,
    branch: w.branch,
    employment_type: w.employment_type,
    tier: w.tier,
    township: w?.township ?? '',
    work_status: w.work_status,
    employment_status: w.employment_status,
    payment_method: (w as any)?.payment_method ?? 'KBZPay',
    payment_account: (w as any)?.payment_account ?? '',
  }
}

function validateForm(form: WorkerForm): Record<string, string> {
  const errs: Record<string, string> = {}
  if (!form.name.trim()) errs.name = 'Name is required'
  if (!form.phone.trim()) errs.phone = 'Phone is required'
  else if (!isValidPhone(form.phone))
    errs.phone = 'Phone must start with 09 and be 9–11 digits'
  return errs
}

// ── Worker Form Fields ────────────────────────────────────────────────────────

function WorkerFormFields({
  form,
  onChange,
  errors,
}: {
  form: WorkerForm
  onChange: (field: keyof WorkerForm, value: string) => void
  errors: Record<string, string>
}) {
  const townships = TOWNSHIPS[form.branch]

  return (
    <div className="space-y-4">
      {/* Name */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">
          အမည် (Name) <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={form.name}
          onChange={(e) => onChange('name', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="Worker name"
        />
        {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
      </div>

      {/* Phone */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">
          ဖုန်းနံပါတ် (Phone) <span className="text-red-500">*</span>
        </label>
        <input
          type="tel"
          value={form.phone}
          onChange={(e) => onChange('phone', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="09xxxxxxxxx"
        />
        {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
      </div>

      {/* Viber ID */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Viber ID</label>
        <input
          type="text"
          value={form.viber_id}
          onChange={(e) => onChange('viber_id', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="Optional"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Payment Method</label>
        <select
          value={form.payment_method}
          onChange={(e) => onChange('payment_method', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="KBZPay">KBZPay</option>
          <option value="WavePay">WavePay</option>
          <option value="CB Pay">CB Pay</option>
          <option value="Bank">Bank</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Payment Account</label>
        <input
          type="text"
          value={form.payment_account}
          onChange={(e) => onChange('payment_account', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="09xxxxxxxxx"
        />
      </div>

      {/* Gender */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-2">
          ကျားမ (Gender)
        </label>
        <div className="flex gap-6">
          {(['female', 'male'] as const).map((g) => (
            <label key={g} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="gender"
                value={g}
                checked={form.gender === g}
                onChange={() => onChange('gender', g)}
              />
              <span className="text-sm text-zinc-700 capitalize">{g}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Branch */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">
          Branch <span className="text-red-500">*</span>
        </label>
        <select
          value={form.branch}
          onChange={(e) => onChange('branch', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="yangon">Yangon</option>
          <option value="mandalay">Mandalay</option>
        </select>
      </div>

      {/* Township */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">
          မြို့နယ် (Township)
        </label>
        <select
          value={form.township}
          onChange={(e) => onChange('township', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="">-- Select township --</option>
          {townships.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Employment Type */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-2">
          အလုပ်အမျိုးအစား <span className="text-red-500">*</span>
        </label>
        <div className="flex gap-2">
          {([
            { value: 'part_time', label: 'Part-time (အချိန်ပိုင်း)' },
            { value: 'full_time', label: 'Full-time (အမြဲတမ်း)' },
          ] as const).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange('employment_type', opt.value)}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                form.employment_type === opt.value
                  ? 'bg-[#29b672] text-white border-[#29b672]'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-[#29b672] hover:text-[#29b672]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tier */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">
          Tier <span className="text-red-500">*</span>
        </label>
        <select
          value={form.tier}
          onChange={(e) => onChange('tier', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="standard">Standard (B-Player)</option>
          <option value="vip">VIP (A-Player / Gold)</option>
        </select>
      </div>

      {/* Work Status */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Work Status</label>
        <select
          value={form.work_status}
          onChange={(e) => onChange('work_status', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="available">Available</option>
          <option value="on_job">On Job</option>
          <option value="off">Off</option>
        </select>
      </div>

      {/* Employment Status */}
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Status</label>
        <select
          value={form.employment_status}
          onChange={(e) => onChange('employment_status', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>
    </div>
  )
}

// ── Add Worker Modal ──────────────────────────────────────────────────────────

function AddWorkerModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void
  onSuccess: () => void
}) {
  const [form, setForm] = useState<WorkerForm>(defaultForm)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  function handleChange(field: keyof WorkerForm, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: '' }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs = validateForm(form)
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      return
    }
    setSubmitting(true)
    setErrorMsg('')
    try {
      await createWorkerAction({
        name: form.name.trim(),
        phone: form.phone.trim(),
        viber_id: form.viber_id.trim() || null,
        gender: form.gender,
        branch: form.branch,
        employment_type: form.employment_type,
        tier: form.tier,
        township: form.township || null,
        work_status: form.work_status,
        employment_status: form.employment_status,
        payment_method: form.payment_method,
        payment_account: form.payment_account.trim() || null,
      })
      setSuccessMsg('Worker ထည့်ပြီးပါပြီ')
      onSuccess()
      setTimeout(() => onClose(), 1000)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create worker')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Worker အသစ် ထည့်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X size={16} />
          </button>
        </div>

        {/* Scrollable form */}
        <form id="add-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-4">
          <WorkerFormFields form={form} onChange={handleChange} errors={errors} />
        </form>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-100 space-y-2">
          {successMsg && <p className="text-xs text-green-600 font-medium">{successMsg}</p>}
          {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="text-sm px-4 py-2 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-form"
              disabled={submitting}
              className="text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60 flex items-center gap-2"
            >
              {submitting && <Loader2 size={13} className="animate-spin" />}
              ထည့်မည်
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Edit Worker Drawer ────────────────────────────────────────────────────────

function EditWorkerDrawer({
  worker,
  onClose,
  onSuccess,
}: {
  worker: Worker
  onClose: () => void
  onSuccess: () => void
}) {
  const [form, setForm] = useState<WorkerForm>(workerToForm(worker))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  function handleChange(field: keyof WorkerForm, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: '' }))
    setSuccessMsg('')
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const errs = validateForm(form)
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      return
    }
    setSubmitting(true)
    setErrorMsg('')
    setSuccessMsg('')
    try {
      await updateWorkerAction(worker.id, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        viber_id: form.viber_id.trim() || null,
        gender: form.gender,
        branch: form.branch,
        employment_type: form.employment_type,
        tier: form.tier,
        township: form.township || null,
        work_status: form.work_status,
        employment_status: form.employment_status,
        payment_method: form.payment_method,
        payment_account: form.payment_account.trim() || null,
      })
      setSuccessMsg('သိမ်းပြီးပါပြီ')
      onSuccess()
      setTimeout(() => onClose(), 1000)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update worker')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    setErrorMsg('')
    try {
      await deleteWorkerAction(worker.id)
      setShowDeleteConfirm(false)
      setSuccessMsg('ဖျက်ပြီးပါပြီ')
      onSuccess()
      setTimeout(() => onClose(), 1000)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete worker')
      setDeleting(false)
      setShowDeleteConfirm(false)
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} />

      {/* Drawer */}
      <div className="fixed right-0 top-0 bottom-0 z-50 w-[400px] bg-white shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <div>
            <h2 className="text-sm font-semibold text-zinc-800">Worker ပြင်ဆင်မည်</h2>
            <p className="text-xs text-zinc-400 mt-0.5">{worker.name}</p>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600">
            <X size={16} />
          </button>
        </div>

        {/* Scrollable form */}
        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-6">
          <form id="edit-form" onSubmit={handleSave}>
            <WorkerFormFields form={form} onChange={handleChange} errors={errors} />
          </form>

          {/* Phase 2 placeholders */}
          <div className="space-y-3">
            <div className="border border-dashed border-zinc-200 rounded-lg px-4 py-3">
              <p className="text-xs text-zinc-400">Worker Stats — Coming soon</p>
            </div>
            <div className="border border-dashed border-zinc-200 rounded-lg px-4 py-3">
              <p className="text-xs text-zinc-400">Availability Calendar — Coming soon</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-100 space-y-2">
          {successMsg && <p className="text-xs text-green-600 font-medium">{successMsg}</p>}
          {errorMsg && <p className="text-xs text-red-500">{errorMsg}</p>}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="text-sm px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              ဖျက်မည်
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="text-sm px-4 py-2 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-form"
                disabled={submitting}
                className="text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60 flex items-center gap-2"
              >
                {submitting && <Loader2 size={13} className="animate-spin" />}
                သိမ်းမည်
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Confirm Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setShowDeleteConfirm(false)}
          />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm mx-4">
            <h3 className="text-sm font-semibold text-zinc-800 mb-2">အတည်ပြုမည်</h3>
            <p className="text-sm text-zinc-600 mb-1">
              ဒီ Worker ကို ဖျက်မှာ သေချာပါသလား?
            </p>
            <p className="text-xs text-zinc-400 mb-4">
              Status Inactive ဖြစ်သွားပါမည် (soft delete)
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="text-sm px-4 py-2 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="text-sm px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 flex items-center gap-2"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                ဖျက်မည်
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ── Local stat card (matches Dashboard style) ─────────────────────────────────

function WorkerStatCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
  accent: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 border-l-4 border-l-[#29b672] p-4 flex items-start gap-3">
      <div className="text-[#29b672] flex-shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-400 tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</p>
        <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
      </div>
    </div>
  )
}

// ── Tier badge ────────────────────────────────────────────────────────────────

function TierBadge({ tier }: { tier: string }) {
  const cls =
    tier === 'vip'
      ? 'bg-purple-50 text-purple-700 border-purple-200'
      : 'bg-zinc-50 text-zinc-600 border-zinc-200'
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${cls}`}>
      {tierLabel(tier)}
    </span>
  )
}

// ── Employment type badge ─────────────────────────────────────────────────────

function EmploymentTypeBadge({ type }: { type: string }) {
  const isFullTime = type === 'full_time'
  const cls = isFullTime
    ? 'bg-blue-50 text-blue-700 border-blue-200'
    : 'bg-zinc-50 text-zinc-500 border-zinc-200'
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${cls}`}>
      {isFullTime ? 'အမြဲတမ်း' : 'အချိန်ပိုင်း'}
    </span>
  )
}

// ── Merged STATUS badge (employment_status + work_status) ─────────────────────

function WorkerStatusBadge({ worker }: { worker: Worker }) {
  if (worker.employment_status === 'inactive') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-500 border-zinc-200">
        Inactive
      </span>
    )
  }
  if (worker.work_status === 'on_job') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-blue-50 text-blue-700 border-blue-200">
        On Job
      </span>
    )
  }
  if (worker.work_status === 'available') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-green-50 text-green-700 border-green-200">
        Available
      </span>
    )
  }
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-md border bg-zinc-50 text-zinc-500 border-zinc-200">
      Off
    </span>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function WorkersPage() {
  const router = useRouter()
  const [workers, setWorkers] = useState<Worker[]>([])
  const [loading, setLoading] = useState(true)
  const [availability, setAvailability] = useState<{
    available: number
    total: number
  } | null>(null)
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active')
  const [tierFilter, setTierFilter] = useState<'all' | 'standard' | 'vip'>('all')
  const [empTypeFilter, setEmpTypeFilter] = useState<'all' | 'full_time' | 'part_time'>('all')

  const [showAddModal, setShowAddModal] = useState(false)
  const [editWorker, setEditWorker] = useState<Worker | null>(null)
  const [activeTab, setActiveTab] = useState<'workers' | 'leaderboard' | 'rules'>('workers')

  // ── Toast auto-dismiss ────────────────────────────────────────────────────
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2000)
    return () => clearTimeout(t)
  }, [toast])

  async function loadData(editor?: string | null) {
    try {
      const [ws, avail] = await Promise.all([
        getWorkers(),
        getWorkerAvailabilityToday().catch(() => null),
      ])
      setWorkers((ws as Worker[]) ?? [])
      setAvailability(avail)
      if (editor === 'new') setShowAddModal(true)
      else if (editor) {
        const worker = ws?.find(w => w?.id === editor)
        if (worker) setEditWorker(worker as Worker)
        else setToast({ type: 'error', msg: 'Worker မတွေ့ပါ' })
      }
    } catch (err) {
      console.error('[WorkersPage] Failed to load data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData(new URLSearchParams(window.location.search).get('edit'))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function closeEditor() {
    setShowAddModal(false)
    setEditWorker(null)
    const date = new URLSearchParams(window.location.search).get('schedule')
    if (date && validDate(date)) router.replace(`/admin/worker-schedule?date=${date}`)
  }

  const filtered = useMemo(() => {
    return workers.filter((w) => {
      if (search.trim()) {
        const q = search.toLowerCase()
        if (!w.name.toLowerCase().includes(q) && !w?.phone.includes(q)) return false
      }
      if (statusFilter !== 'all' && w.employment_status !== statusFilter) return false
      if (tierFilter !== 'all' && w.tier !== tierFilter) return false
      if (empTypeFilter !== 'all' && w.employment_type !== empTypeFilter) return false
      return true
    })
  }, [workers, search, statusFilter, tierFilter, empTypeFilter])

  // ── Stats ──────────────────────────────────────────────────────────────────
  const activeCount = useMemo(
    () => workers.filter((w) => w.employment_status === 'active').length,
    [workers],
  )
  const inactiveCount = useMemo(
    () => workers.filter((w) => w.employment_status === 'inactive').length,
    [workers],
  )

  // ── Toggle handler (used by RowMenu) ───────────────────────────────────────
  async function handleToggle(worker: Worker) {
    const isActive = worker.employment_status === 'active'
    const action = isActive ? 'Deactivate' : 'Activate'
    if (!window.confirm(`${worker.name} — ${action} မှာ သေချာပါသလား?`)) return
    try {
      await toggleWorkerStatusAction(worker.id, isActive ? 'inactive' : 'active')
      await loadData()
      setToast({ type: 'ok', msg: `${worker.name} ${isActive ? 'deactivate' : 'activate'} ပြီးပါပြီ` })
    } catch (err) {
      setToast({ type: 'error', msg: err instanceof Error ? err.message : 'Status ပြောင်းမအောင်မြင်ပါ' })
    }
  }

  async function handleCopyPhone(phoneNumber: string) {
    try {
      await navigator.clipboard.writeText(phoneNumber)
      setToast({ type: 'ok', msg: 'ဖုန်းနံပါတ် ကူးပြီး' })
    } catch {
      setToast({ type: 'error', msg: 'ကူးယူမရပါ' })
    }
  }

  return (
    <>
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-16 md:pt-8 pb-8 space-y-6">

        {/* ── Toast ── */}
        {toast && (
          <div
            className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-xl
              shadow-lg text-sm font-medium transition-all
              ${toast.type === 'error'
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-green-50 text-green-700 border border-green-200'
              }`}
          >
            {toast.msg}
            <button onClick={() => setToast(null)} className="text-current opacity-60 hover:opacity-100">
              <X size={14} />
            </button>
          </div>
        )}

        {/* ── A) Header ── */}
        <div className="flex items-center flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-bold text-zinc-900">Workers</h1>
            <p className="text-sm text-zinc-500 mt-0.5">Worker စီမံခန့်ခွဲမှု</p>
          </div>
          <Link href="/admin/worker-schedule" className="ml-auto text-sm font-medium text-emerald-700 hover:underline">
            Worker Schedule
          </Link>
          <button
            onClick={() => setShowAddModal(true)}
            className="text-sm bg-[#29b672] hover:bg-[#34c47e] text-white font-medium
              px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Plus size={14} />
            Worker အသစ်
          </button>
        </div>

        <div className="flex gap-1 border-b border-zinc-200">
          {([
            ['workers', 'Workers'],
            ['leaderboard', 'KPI Leaderboard'],
            ['rules', 'KPI Rules'],
          ] as const).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab ? 'border-[#29b672] text-[#17834e]' : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'leaderboard' && <KpiLeaderboard />}
        {activeTab === 'rules' && <KpiRulesEditor />}

        {activeTab === 'workers' && <>

        {/* ── B) Stats Cards ── */}
        {!loading && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <WorkerStatCard
              label="Total Workers"
              value={workers.length}
              sub="all branches"
              icon={<Users className="w-4 h-4" />}
              accent="border-l-blue-400"
            />
            <WorkerStatCard
              label="Active"
              value={activeCount}
              sub="currently active"
              icon={<UserCheck className="w-4 h-4" />}
              accent="border-l-green-400"
            />
            <WorkerStatCard
              label="ယနေ့ Schedule"
              value={availability?.available ?? '—'}
              sub="အနည်းဆုံး 1 ဆိုင်းရှိသူ"
              icon={<CheckCircle2 className="w-4 h-4" />}
              accent="border-l-emerald-400"
            />
            <WorkerStatCard
              label="Inactive"
              value={inactiveCount}
              sub="deactivated"
              icon={<UserX className="w-4 h-4" />}
              accent="border-l-zinc-300"
            />
          </div>
        )}

        {/* ── C) Filter Row — single row ── */}
        <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[220px]">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg
                  focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] focus:border-zinc-400
                  placeholder:text-zinc-400"
              />
            </div>

            {/* Status pills */}
            <div className="flex items-center gap-1">
              {(['all', 'active', 'inactive'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    statusFilter === s
                      ? 'bg-[#29b672] text-white'
                      : 'text-zinc-600 hover:border-[#29b672] hover:text-[#29b672] border border-zinc-200'
                  }`}
                >
                  {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>

            {/* Tier pills */}
            <div className="flex items-center gap-1">
              {(['all', 'standard', 'vip'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    tierFilter === t
                      ? 'bg-[#29b672] text-white'
                      : 'text-zinc-600 hover:border-[#29b672] hover:text-[#29b672] border border-zinc-200'
                  }`}
                >
                  {t === 'all' ? 'All' : tierLabel(t)}
                </button>
              ))}
            </div>

            {/* Employment type pills */}
            <div className="flex items-center gap-1">
              {([
                { value: 'all', label: 'All' },
                { value: 'full_time', label: 'အမြဲတမ်း' },
                { value: 'part_time', label: 'အချိန်ပိုင်း' },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setEmpTypeFilter(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    empTypeFilter === opt.value
                      ? 'bg-[#29b672] text-white'
                      : 'text-zinc-600 hover:border-[#29b672] hover:text-[#29b672] border border-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Count */}
            <div className="ml-auto">
              <span className="text-sm text-zinc-500">
                <span className="font-semibold text-zinc-800">{filtered.length}</span> workers
              </span>
            </div>
          </div>
        </div>

        {/* ── D + G) Table or States ── */}
        {loading ? (
          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden animate-pulse">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-16 border-b border-zinc-100 bg-zinc-50/40" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          workers.length === 0 ? (
            /* G: Empty state — no workers at all */
            <div className="bg-white border border-zinc-200 rounded-xl py-20 text-center">
              <Users size={32} className="mx-auto text-zinc-200 mb-3" />
              <p className="text-sm text-zinc-500 mb-4">Worker မရှိသေးပါ</p>
              <button
                onClick={() => setShowAddModal(true)}
                className="text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e]"
              >
                + Worker အသစ်
              </button>
            </div>
          ) : (
            /* G: Search/filter no results */
            <div className="bg-white border border-zinc-200 rounded-xl py-16 text-center">
              <p className="text-sm text-zinc-400">ရှာဖွေမှု ရလဒ် မရှိပါ</p>
            </div>
          )
        ) : (
          /* D: Table */
          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-zinc-100 bg-zinc-50">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[200px]">
                      Worker
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Phone
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Township
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Branch
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Type
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Tier
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Status
                    </th>
                    <th className="px-4 py-3 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((worker) => (
                    <tr
                      key={worker.id}
                      className="border-b border-zinc-100 hover:bg-[#f0faf4] cursor-pointer transition-colors"
                      onClick={() => router.push(`/admin/workers/${worker.id}`)}
                    >
                      {/* Worker column — initials avatar + name + gender */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#e8f5ee] text-[#29b672] text-xs font-semibold
                            flex items-center justify-center flex-shrink-0 select-none">
                            {worker.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-zinc-900">{worker.name}</p>
                            <p className="text-xs text-zinc-500 capitalize">{worker.gender}</p>
                          </div>
                        </div>
                      </td>

                      {/* Phone — copy-to-clipboard */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-zinc-600 font-mono">
                            {worker.phone}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleCopyPhone(worker.phone)
                            }}
                            className="p-1 rounded hover:bg-zinc-100 text-gray-400 hover:text-gray-600 transition-colors"
                            aria-label="Copy phone"
                          >
                            <Copy size={14} />
                          </button>
                        </div>
                      </td>

                      {/* Township */}
                      <td className="px-4 py-3">
                        <span className="text-sm text-zinc-700">
                          {worker.township ?? <span className="text-zinc-300">—</span>}
                        </span>
                      </td>

                      {/* Branch */}
                      <td className="px-4 py-3">
                        <span className="text-xs text-zinc-500 capitalize">{worker.branch}</span>
                      </td>

                      {/* Employment Type */}
                      <td className="px-4 py-3">
                        <EmploymentTypeBadge type={worker.employment_type} />
                      </td>

                      {/* Tier */}
                      <td className="px-4 py-3">
                        <TierBadge tier={worker.tier ?? 'standard'} />
                      </td>

                      {/* STATUS — merged column */}
                      <td className="px-4 py-3">
                        <WorkerStatusBadge worker={worker} />
                      </td>

                      {/* ⋯ menu */}
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowMenu
                          items={[
                            {
                              label: 'View',
                              onClick: () => router.push(`/admin/workers/${worker.id}`),
                            },
                            {
                              label: 'Edit',
                              icon: <Pencil size={14} />,
                              onClick: () => setEditWorker(worker),
                            },
                            {
                              label: worker.employment_status === 'active' ? 'Deactivate' : 'Activate',
                              icon: worker.employment_status === 'active'
                                ? <ShieldOff size={14} />
                                : <ShieldCheck size={14} />,
                              className: worker.employment_status === 'active'
                                ? 'text-red-600'
                                : 'text-green-700',
                              onClick: () => handleToggle(worker),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </>}
      </div>

      {/* Add Worker Modal */}
      {showAddModal && (
        <AddWorkerModal
          onClose={closeEditor}
          onSuccess={() => loadData()}
        />
      )}

      {/* Edit Worker Drawer */}
      {editWorker && (
        <EditWorkerDrawer
          worker={editWorker}
          onClose={closeEditor}
          onSuccess={() => loadData()}
        />
      )}
    </>
  )
}
