'use client'

import { useState, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  X, Loader2, Search, Copy,
  Package, AlertTriangle, CheckSquare, Layers, RefreshCw, Eye, Calendar,
} from 'lucide-react'
import type { PackageRow, PackageWorkerInfo } from './page'
import PackageCreateModal from './PackageCreateModal'
import NewBookingForm from '@/app/admin/components/NewBookingForm'
import RowMenu from '../components/RowMenu'
import { formatDate, formatMMK, tierLabel } from '@/lib/admin-formatters'
import {
  updatePackageNotesAction,
  extendPackageExpiryAction,
  addPackageSessionsAction,
} from '../actions'

// ── Stats card (matches Dashboard StatCard style) ──────────────────────────────

interface StatCardProps {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
  accent: string
  highlight?: boolean
}

function PkgStatCard({ label, value, sub, icon, accent, highlight }: StatCardProps) {
  return (
    <div
      className={`rounded-xl border border-l-4 border-l-[#29b672] p-4 flex items-start gap-3
        ${highlight ? 'bg-amber-50 border-gray-100' : 'bg-white border-gray-100'}`}
    >
      <div className="text-[#29b672] flex-shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-400 tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</p>
        <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
      </div>
    </div>
  )
}

// ── Package status badge ──────────────────────────────────────────────────────

const PKG_STATUS_STYLE: Record<string, string> = {
  active: 'bg-green-50 text-green-700 ring-green-200',
  expired: 'bg-red-50 text-red-700 ring-red-200',
  fully_used: 'bg-zinc-100 text-zinc-500 ring-zinc-200',
  paused: 'bg-amber-50 text-amber-700 ring-amber-200',
  cancelled: 'bg-red-50 text-red-700 ring-red-200',
}
const PKG_STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  expired: 'Expired',
  fully_used: 'Completed',
  paused: 'Paused',
  cancelled: 'Cancelled',
}

function PackageStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset
        ${PKG_STATUS_STYLE[status] ?? 'bg-zinc-100 text-zinc-500 ring-zinc-200'}`}
    >
      {PKG_STATUS_LABEL[status] ?? status}
    </span>
  )
}

// ── Expiry helpers ────────────────────────────────────────────────────────────

function getDaysLeft(expiryDate: string): number {
  const expiry = new Date(expiryDate + 'T00:00:00')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.ceil((expiry.getTime() - today.getTime()) / 86400000)
}

// ── Package action modals ──────────────────────────────────────────────────────

function EditNotesModal({
  pkg,
  onClose,
  onSaved,
}: { pkg: PackageRow; onClose: () => void; onSaved: () => void }) {
  const [notes, setNotes] = useState(pkg.notes ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await updatePackageNotesAction(pkg.id, notes.trim() || null)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Package မှတ်ချက် ပြင်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">မှတ်ချက်</label>
            <textarea
              value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] resize-none"
              placeholder="Optional"
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
            <button type="submit" disabled={submitting} className="flex items-center gap-2 text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60">
              {submitting && <Loader2 size={13} className="animate-spin" />}
              သိမ်းမည်
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ExtendExpiryModal({
  pkg,
  onClose,
  onSaved,
}: { pkg: PackageRow; onClose: () => void; onSaved: () => void }) {
  const [newExpiry, setNewExpiry] = useState(pkg.expiry_date)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!newExpiry || newExpiry <= pkg.expiry_date) {
      setError('ရက်သတ်မှတ်ချက် လက်ရှိထက် နောက်ကျဖို့ လိုပါသည်')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await extendPackageExpiryAction(pkg.id, newExpiry)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Expiry ရက် တိုးမည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">
              လက်ရှိ ကုန်ဆုံးရက်: <span className="text-zinc-700">{formatDate(pkg.expiry_date)}</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">ရက်သစ် <span className="text-red-500">*</span></label>
            <input
              type="date" value={newExpiry} min={pkg.expiry_date}
              onChange={(e) => { setNewExpiry(e.target.value); setError('') }}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
            <button type="submit" disabled={submitting} className="flex items-center gap-2 text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60">
              {submitting && <Loader2 size={13} className="animate-spin" />}
              သိမ်းမည်
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AddSessionsModal({
  pkg,
  onClose,
  onSaved,
}: { pkg: PackageRow; onClose: () => void; onSaved: () => void }) {
  const [count, setCount] = useState('1')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const n = parseInt(count, 10)
    if (!n || n < 1) { setError('1 ခုနှင့် အထက် ထည့်ပေးပါ'); return }
    setSubmitting(true)
    setError('')
    try {
      await addPackageSessionsAction(pkg.id, n)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Sessions ထပ်ထည့်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
          <p className="text-xs text-zinc-500">
            လက်ရှိ: {pkg.remaining_sessions}/{pkg.total_sessions} sessions
          </p>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">ထပ်ထည့်မည့် အရေအတွက် <span className="text-red-500">*</span></label>
            <input
              type="number" value={count} min={1} max={100}
              onChange={(e) => { setCount(e.target.value); setError('') }}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">Cancel</button>
            <button type="submit" disabled={submitting} className="flex items-center gap-2 text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60">
              {submitting && <Loader2 size={13} className="animate-spin" />}
              ထည့်မည်
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Filter types ──────────────────────────────────────────────────────────────

type PkgMenuAction = 'editNotes' | 'extendExpiry' | 'addSessions' | null
type StatusFilter = 'all' | 'active' | 'paused' | 'cancelled' | 'expired' | 'fully_used'

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'All',
  active: 'Active',
  paused: 'Paused',
  cancelled: 'Cancelled',
  expired: 'Expired',
  fully_used: 'Completed',
}

// ── Main component ─────────────────────────────────────────────────────────────

interface Props {
  packages: PackageRow[]
  pkgWorkers: PackageWorkerInfo[]
}

export default function PackagesPageClient({ packages, pkgWorkers }: Props) {
  const router = useRouter()
  const [showModal, setShowModal] = useState(false)
  const [initialCustomer, setInitialCustomer] = useState<{ id: string; name: string; phone: string } | null>(null)
  const [renewFromPackage, setRenewFromPackage] = useState<PackageRow | null>(null)
  const [showBookingModal, setShowBookingModal] = useState(false)
  const [bookingPackage, setBookingPackage] = useState<PackageRow | null>(null)
  const [menuTarget, setMenuTarget] = useState<{ pkg: PackageRow; action: Exclude<PkgMenuAction, null> } | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const [toast, setToast] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  function showToast(t: { type: 'ok' | 'error'; msg: string }, ms = 2000) {
    setToast(t)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms)
  }

  const handleCopyPhone = useCallback(async (phoneNumber: string) => {
    try {
      await navigator.clipboard.writeText(phoneNumber)
      showToast({ type: 'ok', msg: 'ဖုန်းနံပါတ် ကူးပြီး' }, 2000)
    } catch {
      showToast({ type: 'error', msg: 'ကူးယူမရပါ' }, 2000)
    }
  }, [])

  // ── Stats ──────────────────────────────────────────────────────────────────
  const totalCount = packages.length
  const activeCount = packages.filter((p) => p.status === 'active').length
  const expiringCount = packages.filter((p) => {
    const dl = getDaysLeft(p.expiry_date)
    return dl > 0 && dl <= 30
  }).length
  const fullyUsedCount = packages.filter(
    (p) => p.used_sessions >= p.total_sessions || p.status === 'fully_used'
  ).length

  // ── Filtered packages ──────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return packages.filter((pkg) => {
      if (search.trim()) {
        const q = search.toLowerCase()
        const matchName = pkg.customer?.name.toLowerCase().includes(q) ?? false
        const matchPhone = pkg.customer?.phone.includes(q) ?? false
        if (!matchName && !matchPhone) return false
      }
      if (statusFilter === 'active') {
        return pkg.status === 'active'
      }
      if (statusFilter === 'paused') {
        return pkg.status === 'paused'
      }
      if (statusFilter === 'cancelled') {
        return pkg.status === 'cancelled'
      }
      if (statusFilter === 'fully_used') {
        return pkg.status === 'fully_used' || pkg.used_sessions >= pkg.total_sessions
      }
      if (statusFilter === 'expired') {
        return pkg.status === 'expired' || getDaysLeft(pkg.expiry_date) <= 0
      }
      return true
    })
  }, [packages, search, statusFilter])

  const handleCreated = useCallback(() => {
    setShowModal(false)
    setInitialCustomer(null)
    setRenewFromPackage(null)
    router.refresh()
  }, [router])

  function handleMenuAction(pkg: PackageRow, action: Exclude<PkgMenuAction, null>) {
    setMenuTarget({ pkg, action })
  }

  function handleModalSaved() {
    setMenuTarget(null)
    router.refresh()
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      {/* Copy-to-clipboard toast */}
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
          <button
            onClick={() => setToast(null)}
            className="text-current opacity-60 hover:opacity-100"
            type="button"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Packages</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Prepaid package စီမံခန့်ခွဲမှု</p>
        </div>
        <button
          onClick={() => { setInitialCustomer(null); setShowModal(true) }}
          className="text-sm bg-[#29b672] hover:bg-[#34c47e] text-white font-medium
            px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
        >
          + Package ဝယ်မည်
        </button>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <PkgStatCard
          label="Total Packages"
          value={totalCount}
          sub="all time"
          icon={<Layers className="w-4 h-4" />}
          accent="border-l-blue-400"
        />
        <PkgStatCard
          label="Active"
          value={activeCount}
          sub="in use"
          icon={<Package className="w-4 h-4" />}
          accent="border-l-green-400"
        />
        <PkgStatCard
          label="Expire ≤30 days"
          value={expiringCount}
          sub="renew opportunity"
          icon={<AlertTriangle className="w-4 h-4" />}
          accent="border-l-amber-400"
          highlight={expiringCount > 0}
        />
        <PkgStatCard
          label="Fully Used"
          value={fullyUsedCount}
          sub="sessions exhausted"
          icon={<CheckSquare className="w-4 h-4" />}
          accent="border-l-zinc-400"
        />
      </div>

      {/* Search + filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name/phone..."
            className="w-full pl-8 pr-3 py-2 text-sm border border-zinc-200 rounded-lg
              focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] bg-white"
          />
        </div>
        <div className="flex items-center gap-1 bg-zinc-100 rounded-lg p-1">
          {(Object.keys(STATUS_FILTER_LABELS) as StatusFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors
                ${statusFilter === f
                  ? 'bg-[#29b672] text-white shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-700'
                }`}
            >
              {STATUS_FILTER_LABELS[f]}
            </button>
          ))}
        </div>
        <span className="ml-auto text-sm text-zinc-500 shrink-0">
          {filtered.length} package{filtered.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Table / empty states */}
      {packages.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-16 text-center shadow-sm">
          <p className="text-zinc-600 font-medium">Package မရှိသေးပါ</p>
          <p className="text-zinc-400 text-sm mt-1">
            &quot;+ Package ဝယ်မည်&quot; နှိပ်ပြီး ပထမ package ဆောက်ပါ
          </p>
          <button
            onClick={() => { setInitialCustomer(null); setShowModal(true) }}
            className="mt-4 text-sm bg-[#29b672] hover:bg-[#34c47e] text-white font-medium
              px-4 py-2 rounded-lg transition-colors"
          >
            + Package ဝယ်မည်
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center shadow-sm">
          <p className="text-zinc-500 text-sm">ရှာဖွေမှု ရလဒ် မရှိပါ</p>
        </div>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[180px]">
                    Customer
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[160px]">
                    Package
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[140px]">
                    Sessions
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[140px]">
                    Expiry
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[120px]">
                    Workers
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                    Status
                  </th>
                  <th className="px-4 py-3 w-10" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((pkg) => {
                  const rowWorkers = pkgWorkers.filter((w) => w.package_id === pkg.id)

                  // Sessions progress bar
                  const pct = pkg.total_sessions > 0 ? pkg.remaining_sessions / pkg.total_sessions : 0
                  const barColor = pct > 0.5 ? 'bg-green-500' : pct > 0.2 ? 'bg-amber-500' : 'bg-red-500'

                  // Expiry
                  const daysLeft = getDaysLeft(pkg.expiry_date)
                  const isExpired = daysLeft <= 0
                  const isExpiring = !isExpired && daysLeft <= 30
                  const expiryBadgeClass = isExpired
                    ? 'bg-red-50 text-red-700'
                    : isExpiring
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-green-50 text-green-700'
                  const expiryText = isExpired
                    ? 'Expired'
                    : isExpiring
                      ? `${daysLeft} days left ⚠️`
                      : `${daysLeft} days left`

                  // Display name
                  const tierDisplay = tierLabel(pkg.service?.tier ?? 'standard')
                  const durationHrs = pkg.service?.duration_hours ?? 3
                  const displayName = `${tierDisplay} ${durationHrs}hr x ${pkg.total_sessions}`

                  // RowMenu items
                  const isRenewable = daysLeft <= 30 || pkg.status === 'fully_used'
                  const menuItems = [
                    {
                      label: 'Package Order တင်',
                      icon: <Calendar size={13} />,
                      onClick: () => {
                        setBookingPackage(pkg)
                        setShowBookingModal(true)
                      },
                    },
                    {
                      label: 'Package Detail',
                      icon: <Eye size={13} />,
                      onClick: () => router.push(`/admin/packages/${pkg.id}`),
                    },
                    {
                      label: 'Renew Package',
                      icon: <RefreshCw size={13} />,
                      onClick: () => {
                        setInitialCustomer({
                          id: pkg.customer?.id ?? '',
                          name: pkg.customer?.name ?? '',
                          phone: pkg.customer?.phone ?? '',
                        })
                        setRenewFromPackage(pkg)
                        setShowModal(true)
                      },
                    },
                  ]

                  return (
                    <>
                      <tr
                        key={pkg.id}
                        className="border-b border-zinc-100 hover:bg-[#f0faf4] transition-colors last:border-0"
                      >
                        {/* CUSTOMER */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-[#e8f5ee] flex items-center justify-center
                              text-[#29b672] font-bold text-xs shrink-0">
                              {pkg.customer?.name[0]?.toUpperCase() ?? '?'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-zinc-900 truncate">
                                {pkg.customer?.name ?? '—'}
                              </p>
                              {pkg?.status === 'cancelled' && pkg?.cancel_reason && (
                                <p className="text-xs text-zinc-400 truncate">{pkg.cancel_reason}</p>
                              )}
                              {pkg.customer?.phone ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-xs text-zinc-600 font-mono">
                                    {pkg.customer?.phone}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void handleCopyPhone(pkg.customer?.phone ?? '')
                                    }}
                                    className="p-1 rounded hover:bg-zinc-100 text-gray-400 hover:text-gray-600 transition-colors"
                                    aria-label="Copy phone"
                                  >
                                    <Copy size={14} />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-zinc-400">—</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* PACKAGE */}
                        <td className="px-4 py-3">
                          <p className="text-sm font-medium text-zinc-900">{displayName}</p>
                          <p className="text-xs text-zinc-500 mt-0.5">{formatMMK(pkg.total_amount)}</p>
                        </td>

                        {/* SESSIONS */}
                        <td className="px-4 py-3">
                          <div className="w-28">
                            <div className="h-2 rounded-full bg-zinc-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${Math.max(pct * 100, 0)}%` }}
                              />
                            </div>
                            <p className="text-xs text-zinc-500 mt-1">
                              {pkg.remaining_sessions}/{pkg.total_sessions} remaining
                            </p>
                          </div>
                        </td>

                        {/* EXPIRY */}
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${expiryBadgeClass}`}>
                            {expiryText}
                          </span>
                          <p className="text-xs text-zinc-400 mt-1">{formatDate(pkg.expiry_date)}</p>
                        </td>

                        {/* WORKERS */}
                        <td className="px-4 py-3">
                          {rowWorkers.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {rowWorkers.map((pw) => (
                                <span
                                  key={pw.worker_id}
                                  className="inline-flex items-center bg-zinc-100 text-zinc-700 text-xs px-2 py-0.5 rounded-full"
                                >
                                  {pw.worker?.name ?? pw.worker_id.slice(0, 8)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-zinc-300 text-sm">—</span>
                          )}
                        </td>

                        {/* STATUS */}
                        <td className="px-4 py-3">
                          <PackageStatusBadge status={pkg.status} />
                        </td>

                        {/* ⋯ MENU */}
                        <td className="px-4 py-3">
                          <RowMenu items={menuItems} />
                        </td>
                      </tr>

                    </>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create modal */}
      {showModal && (
        <PackageCreateModal
          initialCustomer={initialCustomer ?? undefined}
          renewFromPackage={renewFromPackage ?? undefined}
          onClose={() => { setShowModal(false); setInitialCustomer(null); setRenewFromPackage(null) }}
          onCreated={handleCreated}
        />
      )}

      {/* Session Booking modal — package context pre-selected */}
      {showBookingModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) { setShowBookingModal(false); setBookingPackage(null) }
          }}
        >
          <div className="flex min-h-full items-start justify-center px-4 py-8">
            <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Session Booking တင်မည်</h2>
                  <p className="text-xs text-violet-700 mt-0.5">
                    Package Session — {bookingPackage?.remaining_sessions ?? 0} sessions ကျန်
                  </p>
                </div>
                <button
                  onClick={() => { setShowBookingModal(false); setBookingPackage(null) }}
                  className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="px-6 py-6">
                <NewBookingForm
                  onClose={() => { setShowBookingModal(false); setBookingPackage(null) }}
                  onSuccess={() => { setShowBookingModal(false); setBookingPackage(null) }}
                  onBookingCreated={() => {
                    try {
                      setShowBookingModal(false)
                      setBookingPackage(null)
                      showToast({ type: 'ok', msg: 'Session booking တင်ပြီးပါပြီ' })
                      router.refresh()
                    } catch {
                      console.log('Session booking created')
                    }
                  }}
                  initialCustomerId={bookingPackage?.customer?.id}
                  initialPackageId={bookingPackage?.id}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Package action modals */}
      {menuTarget?.action === 'editNotes' && (
        <EditNotesModal
          pkg={menuTarget.pkg}
          onClose={() => setMenuTarget(null)}
          onSaved={handleModalSaved}
        />
      )}
      {menuTarget?.action === 'extendExpiry' && (
        <ExtendExpiryModal
          pkg={menuTarget.pkg}
          onClose={() => setMenuTarget(null)}
          onSaved={handleModalSaved}
        />
      )}
      {menuTarget?.action === 'addSessions' && (
        <AddSessionsModal
          pkg={menuTarget.pkg}
          onClose={() => setMenuTarget(null)}
          onSaved={handleModalSaved}
        />
      )}
    </div>
  )
}
