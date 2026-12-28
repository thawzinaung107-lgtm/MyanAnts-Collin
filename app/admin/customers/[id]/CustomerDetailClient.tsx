'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  MapPin,
  Phone,
  ChevronRight,
  MoreHorizontal,
  Loader2,
  PackageOpen,
  X,
  Pencil,
  Archive,
} from 'lucide-react'
import type { CustomerDetailData, PackageDetailRow, CustomerAddress, BookingHistoryRow } from './page'
import type { BookingStatus } from '@/types/database'
import { formatDate, formatDateLong, formatMMK } from '@/lib/admin-formatters'
import { expirePackageAction } from '../actions'
import { updateCustomerAction, archiveCustomerAction } from '../../actions'
import StatusBadge from '@/app/admin/components/StatusBadge'
import { toggleCustomerOptOutAction } from '@/app/admin/follow-ups/actions'

/** Days until expiry (negative = already expired) */
function daysUntil(dateStr: string): number {
  const diff = new Date(dateStr + 'T00:00:00').getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

/** Progress bar color based on remaining sessions fraction */
function progressColor(remaining: number, total: number): string {
  const pct = total > 0 ? remaining / total : 0
  if (pct > 0.5) return 'bg-green-500'
  if (pct > 0.2) return 'bg-amber-400'
  return 'bg-red-500'
}

// ── Package Card ──────────────────────────────────────────────────────────────

function PackageCard({
  pkg,
  customerId,
  onFilterBookings,
  filterActive,
}: {
  pkg: PackageDetailRow
  customerId: string
  onFilterBookings: (id: string | null) => void
  filterActive: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return
    function handler(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [menuOpen])

  const pct = pkg.total_sessions > 0
    ? Math.round((pkg.remaining_sessions / pkg.total_sessions) * 100)
    : 0
  const daysLeft = daysUntil(pkg.expiry_date)
  const isExpired = pkg.status !== 'active'

  const workers = [...(pkg.package_workers ?? [])]
    .sort((a, b) => a.rotation_order - b.rotation_order)
    .map((pw) => pw.workers?.name)
    .filter(Boolean)

  async function handleCancel() {
    setCancelling(true)
    setCancelError('')
    try {
      await expirePackageAction(pkg.id, customerId)
      setShowCancelConfirm(false)
    } catch (e) {
      setCancelError(e instanceof Error ? e.message : 'Failed')
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className={`bg-white border rounded-xl p-5 space-y-4 ${
      isExpired ? 'border-zinc-200 opacity-70' : 'border-zinc-200 shadow-sm'
    }`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-zinc-800">{pkg.package_name}</p>
          {pkg.per_visit_price && (
            <p className="text-xs text-zinc-400 mt-0.5">
              {formatMMK(pkg.per_visit_price)} / session
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 relative" ref={menuRef}>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
            pkg.status === 'active' ? 'bg-green-100 text-green-700'
            : pkg.status === 'expired' ? 'bg-red-100 text-red-600'
            : 'bg-zinc-100 text-zinc-500'
          }`}>
            {pkg.status === 'active' ? 'Active' : pkg.status === 'expired' ? 'Expired' : 'Used Up'}
          </span>
          {/* ⋯ Menu */}
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <MoreHorizontal size={14} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-20 bg-white border border-zinc-200 rounded-xl shadow-lg
              py-1 min-w-[160px] text-sm">
              <button
                onClick={() => {
                  onFilterBookings(filterActive ? null : pkg.id)
                  setMenuOpen(false)
                }}
                className="w-full text-left px-4 py-2 hover:bg-zinc-50 text-zinc-700 transition-colors"
              >
                {filterActive ? 'စစ်ထုတ်မှု ဖြုတ်မည်' : 'Bookings ကြည့်မည်'}
              </button>
              {pkg.status === 'active' && (
                <button
                  onClick={() => { setShowCancelConfirm(true); setMenuOpen(false) }}
                  className="w-full text-left px-4 py-2 hover:bg-red-50 text-red-600 transition-colors"
                >
                  Package ပယ်ဖျက်မည်
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs text-zinc-500">
          <span>{pkg.remaining_sessions}/{pkg.total_sessions} sessions</span>
          <span>{pct}% remaining</span>
        </div>
        <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${progressColor(pkg.remaining_sessions, pkg.total_sessions)}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Expiry */}
      <div className="text-xs text-zinc-500">
        <span>ကုန်ဆုံးရက်: </span>
        <span className={daysLeft < 30 && !isExpired ? 'text-amber-600 font-medium' : ''}>
          {formatDateLong(pkg.expiry_date)}
        </span>
        {!isExpired && (
          <span className={`ml-1 ${daysLeft < 0 ? 'text-red-500' : daysLeft < 30 ? 'text-amber-600' : 'text-zinc-400'}`}>
            ({daysLeft < 0 ? `${Math.abs(daysLeft)} ရက် ကျော်ပြီ` : `${daysLeft} ရက် ကျန်`})
          </span>
        )}
      </div>

      {/* Dedicated workers */}
      {workers.length > 0 && (
        <div className="text-xs text-zinc-500">
          <span className="font-medium">Workers: </span>
          {workers.join(', ')}
        </div>
      )}

      {/* Cancel confirm */}
      {showCancelConfirm && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
          <p className="text-sm text-red-700 font-medium">Package ပယ်ဖျက်မည်</p>
          <p className="text-xs text-red-600">
            ဤ package ကို expired အဖြစ် မှတ်သားပါမည်။ ကျန် sessions {pkg.remaining_sessions} ခု ပျက်ပြယ်မည်။
          </p>
          {cancelError && <p className="text-xs text-red-600">{cancelError}</p>}
          <div className="flex gap-2">
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-red-600 text-white
                rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
            >
              {cancelling && <Loader2 size={11} className="animate-spin" />}
              ပယ်ဖျက်မည်
            </button>
            <button
              onClick={() => setShowCancelConfirm(false)}
              className="text-xs px-3 py-1.5 border border-zinc-300 text-zinc-600 rounded-lg
                hover:bg-zinc-50 transition-colors"
            >
              မဟုတ်
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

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

// ── Edit Customer Modal ───────────────────────────────────────────────────────

interface EditCustomerForm {
  name: string
  phone: string
  township: string
  branch: 'yangon' | 'mandalay' | ''
  notes: string
}

function EditCustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: CustomerDetailData
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<EditCustomerForm>({
    name: customer.name,
    phone: customer.phone,
    township: customer.township ?? '',
    branch: (customer.branch as 'yangon' | 'mandalay') ?? 'yangon',
    notes: customer.notes ?? '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const townships = form.branch ? TOWNSHIPS[form.branch as 'yangon' | 'mandalay'] : []

  function set(field: keyof EditCustomerForm, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setError('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { setError('အမည် ထည့်ပေးပါ'); return }
    if (!form.phone.trim()) { setError('ဖုန်းနံပါတ် ထည့်ပေးပါ'); return }
    if (!/^09\d{7,9}$/.test(form.phone)) { setError('ဖုန်းနံပါတ် မှားနေပါသည် (09xxxxxxx)'); return }

    setSubmitting(true)
    setError('')
    try {
      await updateCustomerAction(customer.id, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        township: form.township || null,
        branch: form.branch || null,
        notes: form.notes.trim() || null,
      })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Customer ပြင်ဆင်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form id="edit-customer-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">အမည် <span className="text-red-500">*</span></label>
            <input
              type="text" value={form.name} onChange={(e) => set('name', e.target.value)}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-300"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">ဖုန်းနံပါတ် <span className="text-red-500">*</span></label>
            <input
              type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-300"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Branch</label>
            <select
              value={form.branch}
              onChange={(e) => { set('branch', e.target.value); set('township', '') }}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-300"
            >
              <option value="yangon">Yangon</option>
              <option value="mandalay">Mandalay</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">မြို့နယ်</label>
            <select
              value={form.township}
              onChange={(e) => set('township', e.target.value)}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-300"
            >
              <option value="">-- ရွေးချယ်ပါ --</option>
              {townships.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">မှတ်ချက်</label>
            <textarea
              value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2}
              className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-300 resize-none"
            />
          </div>
        </form>
        <div className="px-6 py-4 border-t border-zinc-100">
          {error && <p className="text-xs text-red-500 mb-3">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">
              Cancel
            </button>
            <button
              type="submit" form="edit-customer-form" disabled={submitting}
              className="flex items-center gap-2 text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60"
            >
              {submitting && <Loader2 size={13} className="animate-spin" />}
              သိမ်းမည်
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Main Component ─────────────────────────────────────────────────────────────

interface Props {
  customer: CustomerDetailData
  packages: PackageDetailRow[]
  addresses: CustomerAddress[]
  bookings: BookingHistoryRow[]
}

export default function CustomerDetailClient({ customer, packages, addresses, bookings }: Props) {
  const router = useRouter()
  const [bookingFilter, setBookingFilter] = useState<string | null>(null) // package_id
  const [showEdit, setShowEdit] = useState(false)
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState('')
  const [optOut, setOptOut] = useState(customer.marketing_opt_out ?? false)
  const [optOutLoading, setOptOutLoading] = useState(false)
  const [optOutError, setOptOutError] = useState('')

  useEffect(() => { setOptOut(customer.marketing_opt_out ?? false) }, [customer.id, customer.marketing_opt_out])

  async function toggleFollowups() {
    const previous = optOut
    setOptOut(!previous)
    setOptOutLoading(true)
    setOptOutError('')
    try {
      const result = await toggleCustomerOptOutAction(customer.id, !previous)
      if (!result.ok) throw new Error(result.error)
      router.refresh()
    } catch (error) {
      setOptOut(previous)
      setOptOutError(error instanceof Error ? error.message : 'ပြောင်းလဲမှု မသိမ်းနိုင်ပါ')
    } finally { setOptOutLoading(false) }
  }

  const totalBookings = bookings.filter((b) => b.status !== 'cancelled').length
  const activePkgs = packages.filter((p) => p.status === 'active')

  const displayedBookings = bookingFilter
    ? bookings.filter((b) => b.package_id === bookingFilter)
    : bookings

  // Address label icons
  const labelIcon = (label: string) => {
    const l = label.toLowerCase()
    if (l.includes('ရုံး') || l.includes('office')) return '🏢'
    if (l.includes('မိဘ')) return '👨‍👩‍👦'
    return '🏠'
  }

  return (
    <>
    <div className="flex-1 overflow-auto">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">

        {/* ── Back navigation ── */}
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-800 transition-colors"
        >
          <ArrowLeft size={14} />
          Customers
        </button>

        {/* ── Profile Card ── */}
        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-6">
          <div className="flex items-start gap-5">
            {/* Avatar */}
            <div className="w-14 h-14 rounded-full bg-[#e8f5ee] flex items-center justify-center
              text-[#29b672] font-bold text-xl shrink-0">
              {customer.name[0]?.toUpperCase() ?? '?'}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <h1 className="text-lg font-bold text-zinc-900">{customer.name}</h1>
              <div className="flex items-center gap-1.5 text-sm text-zinc-500 mt-1">
                <Phone size={12} />
                <span className="font-mono">{customer.phone}</span>
              </div>
              {(customer.township || customer.branch) && (
                <div className="flex items-center gap-1.5 text-sm text-zinc-400 mt-0.5">
                  <MapPin size={12} />
                  <span>
                    {[customer.township, customer.branch && (customer.branch === 'yangon' ? 'Yangon' : 'Mandalay')]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
              )}
              {customer.notes && (
                <p className="text-xs text-zinc-400 mt-2 bg-zinc-50 rounded-lg px-3 py-2">
                  📝 {customer.notes}
                </p>
              )}
            </div>

            {/* Stats + Actions */}
            <div className="text-right shrink-0 space-y-3">
              <div className="space-y-1">
                <div>
                  <p className="text-xl font-bold text-zinc-900">{totalBookings}</p>
                  <p className="text-xs text-zinc-400">total bookings</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-400">Joined</p>
                  <p className="text-sm text-zinc-600">{formatDate(customer.created_at)}</p>
                </div>
              </div>
              {/* Edit + Archive */}
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setShowEdit(true)}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-zinc-200
                    text-zinc-600 rounded-lg hover:bg-zinc-50 transition-colors"
                >
                  <Pencil size={11} />
                  Edit
                </button>
                <button
                  onClick={() => { setShowArchiveConfirm(true); setArchiveError('') }}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-zinc-200
                    text-zinc-400 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
                >
                  <Archive size={11} />
                  Archive
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-zinc-100 pt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-zinc-800">Follow-Up Messages</p>
              <p className="text-xs text-zinc-500 mt-1">{optOut ? 'Follow-up စာများ ပိတ်ထားသည်' : 'Follow-up စာများ ဖွင့်ထားသည်'}</p>
              {optOutError && <p role="alert" className="text-xs text-red-600 mt-1">{optOutError}</p>}
            </div>
            <button type="button" role="switch" aria-label="Follow-Up Messages" aria-checked={!optOut} disabled={optOutLoading} onClick={toggleFollowups}
              className={`rounded-full px-4 py-2 text-xs font-medium text-white disabled:opacity-50 ${optOut ? 'bg-zinc-400' : 'bg-[#29b672]'}`}>
              {optOutLoading ? 'သိမ်းနေသည်…' : optOut ? 'OFF' : 'ON'}
            </button>
          </div>

          {/* Archive Confirm */}
          {showArchiveConfirm && (
            <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-4 space-y-2">
              <p className="text-sm text-red-700 font-medium">Customer ကို archive လုပ်မည်</p>
              <p className="text-xs text-red-600">
                ဤ customer သည် list မှ ဖျောက်ပြီး archived ဖြစ်သွားမည်။ Active package / upcoming booking ရှိပါက ပြုလုပ်မရပါ။
              </p>
              {archiveError && <p className="text-xs text-red-600 font-medium">{archiveError}</p>}
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    setArchiving(true)
                    setArchiveError('')
                    try {
                      await archiveCustomerAction(customer.id)
                      router.push('/admin/customers')
                    } catch (e) {
                      setArchiveError(e instanceof Error ? e.message : 'Failed')
                      setArchiving(false)
                    }
                  }}
                  disabled={archiving}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-red-600 text-white
                    rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
                >
                  {archiving && <Loader2 size={11} className="animate-spin" />}
                  Archive မည်
                </button>
                <button
                  onClick={() => { setShowArchiveConfirm(false); setArchiveError('') }}
                  className="text-xs px-3 py-1.5 border border-zinc-300 text-zinc-600 rounded-lg hover:bg-zinc-50"
                >
                  မဟုတ်
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Active Packages ── */}
        {packages.length > 0 && (
          <section>
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3 flex items-center gap-2">
              <PackageOpen size={13} />
              Packages ({activePkgs.length} active)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {packages.map((pkg) => (
                <PackageCard
                  key={pkg.id}
                  pkg={pkg}
                  customerId={customer.id}
                  onFilterBookings={setBookingFilter}
                  filterActive={bookingFilter === pkg.id}
                />
              ))}
            </div>
          </section>
        )}

        {/* ── Saved Addresses ── */}
        {addresses.length > 0 && (
          <section>
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3 flex items-center gap-2">
              <MapPin size={13} />
              Saved Addresses ({addresses.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`bg-white border rounded-xl p-4 ${
                    addr.is_default ? 'border-blue-200 bg-blue-50/30' : 'border-zinc-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <span className="text-base mt-0.5">{labelIcon(addr.label)}</span>
                      <div>
                        <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          {addr.label}
                          {addr.is_default && (
                            <span className="ml-1.5 text-blue-600 normal-case font-medium">✓ Default</span>
                          )}
                        </p>
                        <p className="text-sm text-zinc-800 mt-0.5">{addr.address}</p>
                        {addr.township && (
                          <p className="text-xs text-zinc-400 mt-0.5">{addr.township}</p>
                        )}
                        {addr.contact_name && (
                          <p className="text-xs text-zinc-400 mt-1">
                            Contact: {addr.contact_name}
                            {addr.contact_phone && ` · ${addr.contact_phone}`}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── Booking History ── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide flex items-center gap-2">
              Booking History ({bookings.length})
            </h2>
            {bookingFilter && (
              <button
                onClick={() => setBookingFilter(null)}
                className="text-xs text-blue-600 hover:text-blue-800 transition-colors"
              >
                ✕ Filter ဖြုတ်မည်
              </button>
            )}
          </div>

          {displayedBookings.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl py-12 flex flex-col items-center gap-2 text-center">
              <p className="text-sm text-zinc-400">Booking မရှိသေးပါ</p>
            </div>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-100 bg-zinc-50">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      ရက်
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Booking #
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      ဝန်ဆောင်မှု
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Type
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Status
                    </th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      စျေးနှုန်း
                    </th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {displayedBookings.map((booking) => (
                    <tr
                      key={booking.id}
                      onClick={() => router.push(`/admin/bookings/${booking.id}`)}
                      className={`border-b border-zinc-50 last:border-0 cursor-pointer
                        transition-colors hover:bg-zinc-50 ${
                          booking.status === 'cancelled' ? 'opacity-60' : ''
                        }`}
                    >
                      {/* Date */}
                      <td className="px-4 py-3 text-zinc-600 text-xs whitespace-nowrap">
                        {formatDate(booking.service_date)}
                      </td>

                      {/* Booking # */}
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-zinc-500">
                          {booking.booking_number}
                        </span>
                      </td>

                      {/* Service */}
                      <td className="px-4 py-3">
                        <span className="text-zinc-700">{booking.service?.name ?? '—'}</span>
                        {booking.service && (
                          <span className="text-xs text-zinc-400 ml-1.5">
                            {booking.service.duration_hours}hr
                            {booking.service.tier === 'vip' && ' · VIP'}
                          </span>
                        )}
                      </td>

                      {/* Type: Prepaid or 1-time */}
                      <td className="px-4 py-3">
                        {booking.package_id ? (
                          <span className="text-xs font-medium bg-[#EEEDFE] text-[#3C3489]
                            px-2 py-0.5 rounded-full">
                            Prepaid
                          </span>
                        ) : (
                          <span className="text-xs text-zinc-400">1-time</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        <StatusBadge status={booking.status as BookingStatus} />
                      </td>

                      {/* Price */}
                      <td className="px-4 py-3 text-right">
                        {booking.package_id ? (
                          <span className="text-zinc-400 text-xs">—</span>
                        ) : (
                          <span className="text-zinc-700 text-xs font-medium">
                            {formatMMK(booking.total_price)}
                          </span>
                        )}
                      </td>

                      {/* Arrow */}
                      <td className="px-4 py-3 text-zinc-300">
                        <ChevronRight size={14} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

      </div>
    </div>

    {showEdit && (
      <EditCustomerModal
        customer={customer}
        onClose={() => setShowEdit(false)}
        onSaved={() => { setShowEdit(false); router.refresh() }}
      />
    )}
    </>
  )
}
