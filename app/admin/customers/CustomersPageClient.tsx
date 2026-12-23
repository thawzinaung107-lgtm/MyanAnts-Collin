'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search, UserRound, X, Loader2, Copy,
  Users, PackageCheck, CalendarCheck, Banknote,
  Eye, Pencil, Archive,
} from 'lucide-react'
import type { CustomerListRow } from './page'
import { formatDate, formatMMK, tierLabel } from '@/lib/admin-formatters'
import { addCustomerAction, updateCustomerAction, archiveCustomerAction, createCustomerAddress } from '../actions'
import RowMenu from '../components/RowMenu'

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

// ── Customer Form ─────────────────────────────────────────────────────────────

interface CustomerForm {
  name: string
  phone: string
  township: string
  branch: 'yangon' | 'mandalay' | ''
  notes: string
  address: string
  addressLabel: 'အိမ်' | 'ရုံး' | 'အခြား'
}

// ── Create Customer Modal ──────────────────────────────────────────────────────

function CreateCustomerModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => void
}) {
  const [form, setForm] = useState<CustomerForm>({
    name: '', phone: '', township: '', branch: 'yangon', notes: '', address: '', addressLabel: 'အိမ်',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const townships = form.branch ? TOWNSHIPS[form.branch as 'yangon' | 'mandalay'] : []

  function set(field: keyof CustomerForm, value: string) {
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
      const result = await addCustomerAction({
        name: form.name.trim(),
        phone: form.phone.trim(),
        township: form.township || null,
        branch: form.branch || null,
        notes: form.notes.trim() || null,
        address: form.address.trim() || null,
      })
      if (form.address.trim()) {
        await createCustomerAddress({
          customer_id: result.id,
          label: form.addressLabel,
          address: form.address.trim(),
          township: form.township || null,
          is_default: true,
        })
      }
      onCreated()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Customer အသစ် ထည့်မည်</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form id="create-customer-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          <CustomerFormFields form={form} set={set} />
        </form>
        <div className="px-6 py-4 border-t border-zinc-100">
          {error && <p className="text-xs text-red-500 mb-3">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="text-sm px-4 py-2 border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50">
              Cancel
            </button>
            <button
              type="submit" form="create-customer-form" disabled={submitting}
              className="flex items-center gap-2 text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] disabled:opacity-60"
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

// ── Edit Customer Modal ───────────────────────────────────────────────────────

function EditCustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: CustomerListRow
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<CustomerForm>({
    name: customer.name,
    phone: customer.phone,
    township: customer.township ?? '',
    branch: (customer.branch as 'yangon' | 'mandalay') ?? 'yangon',
    notes: customer.notes ?? '',
    address: customer.address ?? '',
    addressLabel: 'အိမ်',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  function set(field: keyof CustomerForm, value: string) {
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
        address: form.address.trim() || null,
      })
      if (form.address.trim()) {
        await createCustomerAddress({
          customer_id: customer.id,
          label: form.addressLabel,
          address: form.address.trim(),
          township: form.township || null,
          is_default: true,
        })
      }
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
          <div>
            <h2 className="text-sm font-semibold text-zinc-800">Customer ပြင်ဆင်မည်</h2>
            <p className="text-xs text-zinc-400 mt-0.5">{customer.name}</p>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X size={16} /></button>
        </div>
        <form id="edit-customer-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          <CustomerFormFields form={form} set={set} />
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

// ── Shared form fields (used by both Create and Edit) ─────────────────────────

function CustomerFormFields({
  form,
  set,
}: {
  form: CustomerForm
  set: (field: keyof CustomerForm, value: string) => void
}) {
  const townships = form.branch ? TOWNSHIPS[form.branch as 'yangon' | 'mandalay'] : []

  return (
    <>
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">အမည် <span className="text-red-500">*</span></label>
        <input
          type="text" value={form.name} onChange={(e) => set('name', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="Customer name"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">ဖုန်းနံပါတ် <span className="text-red-500">*</span></label>
        <input
          type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
          placeholder="09xxxxxxxxx"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">Branch</label>
        <select
          value={form.branch}
          onChange={(e) => { set('branch', e.target.value); set('township', '') }}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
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
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]"
        >
          <option value="">-- ရွေးချယ်ပါ --</option>
          {townships.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-xs font-medium text-zinc-500">လိပ်စာ</label>
          <div className="flex rounded-md border border-zinc-200 overflow-hidden text-xs">
            {(['အိမ်', 'ရုံး', 'အခြား'] as const).map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={() => set('addressLabel', lbl)}
                className={`px-2 py-0.5 font-medium transition-colors ${
                  form.addressLabel === lbl
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-zinc-500 hover:bg-zinc-50'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <textarea
          value={form.address} onChange={(e) => set('address', e.target.value)} rows={2}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] resize-none"
          placeholder="ဥ.မ. အမှတ် ၁၂၃, ကမ္ဘာအောင်လမ်း"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-500 mb-1">မှတ်ချက်</label>
        <textarea
          value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2}
          className="w-full border border-zinc-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672] resize-none"
          placeholder="Optional"
        />
      </div>
    </>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getActivePackage(packages: CustomerListRow['packages']) {
  return packages.find((p) => p.status === 'active') ?? null
}

function BranchBadge({ branch }: { branch: string | null }) {
  if (!branch) return null
  const isYgn = branch === 'yangon'
  return (
    <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full capitalize ${
      isYgn ? 'bg-blue-50 text-blue-600' : 'bg-orange-50 text-orange-600'
    }`}>
      {isYgn ? 'Yangon' : 'Mandalay'}
    </span>
  )
}

// ── Local stat card (same pattern as Dashboard) ───────────────────────────────

function CustomerStatCard({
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

// ── Main Component ─────────────────────────────────────────────────────────────

interface Props {
  customers: CustomerListRow[]
  spentByCustomer: Record<string, number>
  lastVisitByCustomer: Record<string, string>
}

type PackageFilter = 'all' | 'has_package' | 'no_package'

export default function CustomersPageClient({
  customers,
  spentByCustomer,
  lastVisitByCustomer,
}: Props) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [pkgFilter, setPkgFilter] = useState<PackageFilter>('all')
  const [showModal, setShowModal] = useState(false)
  const [editCustomer, setEditCustomer] = useState<CustomerListRow | null>(null)
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null)

  // ── Stats ──────────────────────────────────────────────────────────────────
  const withPackageCount = useMemo(
    () => customers.filter((c) => getActivePackage(c.packages) !== null).length,
    [customers],
  )

  const activeThisMonthCount = useMemo(() => {
    const thisMonth = new Date().toISOString().slice(0, 7) // "YYYY-MM"
    return customers.filter((c) => {
      const lv = lastVisitByCustomer[c.id]
      return lv && lv.startsWith(thisMonth)
    }).length
  }, [customers, lastVisitByCustomer])

  const totalSpent = useMemo(
    () => Object.values(spentByCustomer).reduce((a, b) => a + b, 0),
    [spentByCustomer],
  )

  // ── Filtered list ──────────────────────────────────────────────────────────
  const displayed = useMemo(() => {
    let list = customers
    // Package filter
    if (pkgFilter === 'has_package') {
      list = list.filter((c) => getActivePackage(c.packages) !== null)
    } else if (pkgFilter === 'no_package') {
      list = list.filter((c) => getActivePackage(c.packages) === null)
    }
    // Search
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          (c.township?.toLowerCase().includes(q) ?? false),
      )
    }
    return list
  }, [customers, search, pkgFilter])

  // ── Archive handler ────────────────────────────────────────────────────────
  async function handleArchive(customer: CustomerListRow) {
    if (!window.confirm(`${customer.name} — Archive မှာ သေချာပါသလား?\n(Active package / upcoming booking ရှိလျှင် archive မပြုနိုင်ပါ)`)) return
    try {
      await archiveCustomerAction(customer.id)
      router.refresh()
      setToast({ type: 'ok', msg: `${customer.name} archive ပြီးပါပြီ` })
    } catch (err) {
      setToast({ type: 'error', msg: err instanceof Error ? err.message : 'Archive မအောင်မြင်ပါ' })
    }
  }

  // ── Toast auto-dismiss ─────────────────────────────────────────────────────
  // (inline via setTimeout to avoid useEffect complexity)
  function showToast(t: typeof toast, ms = 4000) {
    setToast(t)
    setTimeout(() => setToast(null), ms)
  }

  async function handleCopyPhone(phoneNumber: string) {
    try {
      await navigator.clipboard.writeText(phoneNumber)
      showToast({ type: 'ok', msg: 'ဖုန်းနံပါတ် ကူးပြီး' }, 2000)
    } catch {
      showToast({ type: 'error', msg: 'ကူးယူမရပါ' }, 2000)
    }
  }

  return (
    <>
      <div className="flex-1 overflow-auto">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

          {/* ── Toast ── */}
          {toast && (
            <div className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-xl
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
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-xl font-bold text-zinc-900">Customers</h1>
              <p className="text-sm text-zinc-500 mt-0.5">{customers.length} ဦး စုစုပေါင်း</p>
            </div>
            <button
              onClick={() => setShowModal(true)}
              className="text-sm bg-[#29b672] hover:bg-[#34c47e] text-white font-medium
                px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5"
            >
              + Customer အသစ်
            </button>
          </div>

          {/* ── B) Stats Cards ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <CustomerStatCard
              label="Total Customers"
              value={customers.length}
              sub="all branches"
              icon={<Users className="w-4 h-4" />}
              accent="border-l-blue-400"
            />
            <CustomerStatCard
              label="Package ရှိ"
              value={withPackageCount}
              sub="active package"
              icon={<PackageCheck className="w-4 h-4" />}
              accent="border-l-violet-400"
            />
            <CustomerStatCard
              label="ဒီလ Active"
              value={activeThisMonthCount}
              sub="this month visit"
              icon={<CalendarCheck className="w-4 h-4" />}
              accent="border-l-emerald-400"
            />
            <CustomerStatCard
              label="Total Spent"
              value={formatMMK(totalSpent)}
              sub="completed bookings"
              icon={<Banknote className="w-4 h-4" />}
              accent="border-l-amber-400"
            />
          </div>

          {/* ── C) Filter Row ── */}
          <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative flex-1 min-w-[220px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search name or phone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg
                    focus:outline-none focus:ring-2 focus:ring-[#29b672]/20 focus:border-[#29b672]
                    placeholder:text-zinc-400"
                />
              </div>

              {/* Package filter pills */}
              <div className="flex items-center gap-1">
                {([
                  { key: 'all', label: 'All' },
                  { key: 'has_package', label: 'Package ရှိ' },
                  { key: 'no_package', label: 'Package မရှိ' },
                ] as const).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setPkgFilter(tab.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                      pkgFilter === tab.key
                        ? 'bg-[#29b672] text-white'
                        : 'text-zinc-600 hover:bg-zinc-100 border border-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Count */}
              <div className="ml-auto">
                <span className="text-sm text-zinc-500">
                  <span className="font-semibold text-zinc-800">{displayed.length}</span> customers
                </span>
              </div>
            </div>
          </div>

          {/* ── D + G) Table or empty states ── */}
          {customers.length === 0 ? (
            /* G: No customers at all */
            <div className="bg-white border border-zinc-200 rounded-xl py-20 flex flex-col items-center gap-3 text-center">
              <UserRound size={32} className="text-zinc-200" />
              <p className="text-sm text-zinc-500">Customer မရှိသေးပါ</p>
              <button
                onClick={() => setShowModal(true)}
                className="text-sm px-4 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e]"
              >
                + Customer အသစ်
              </button>
            </div>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
              {displayed.length === 0 ? (
                /* G: Search / filter no results */
                <div className="py-16 flex flex-col items-center gap-2 text-center">
                  <UserRound size={28} className="text-zinc-200" />
                  <p className="text-sm text-zinc-400">ရှာဖွေမှု ရလဒ် မရှိပါ</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-zinc-100 bg-zinc-50">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide min-w-[180px]">
                          Customer
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          Phone
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          Township
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          Package
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          Total Spent
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                          Last Visit
                        </th>
                        <th className="px-4 py-3 w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {displayed.map((customer) => {
                        const activePkg = getActivePackage(customer.packages)
                        const spent = spentByCustomer[customer.id]
                        const lastVisit = lastVisitByCustomer[customer.id]

                        return (
                          <tr
                            key={customer.id}
                            onClick={() => router.push(`/admin/customers/${customer.id}`)}
                            className="border-b border-zinc-100 hover:bg-[#f0faf4] cursor-pointer transition-colors last:border-0"
                          >
                            {/* CUSTOMER — initials + name */}
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-[#e8f5ee] flex items-center justify-center
                                  text-[#29b672] font-bold text-sm shrink-0">
                                  {customer.name[0]?.toUpperCase() ?? '?'}
                                </div>
                                <p className="text-sm font-medium text-zinc-900 truncate">
                                  {customer.name}
                                </p>
                              </div>
                            </td>

                            {/* PHONE — copy-to-clipboard */}
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-zinc-600 font-mono">
                                  {customer.phone}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    void handleCopyPhone(customer.phone)
                                  }}
                                  className="p-1 rounded hover:bg-zinc-100 text-gray-400 hover:text-gray-600 transition-colors"
                                  aria-label="Copy phone"
                                >
                                  <Copy size={14} />
                                </button>
                              </div>
                            </td>

                            {/* TOWNSHIP + branch badge */}
                            <td className="px-4 py-3">
                              <p className="text-sm text-zinc-700">
                                {customer.township ?? <span className="text-zinc-300">—</span>}
                              </p>
                              {customer.branch && (
                                <div className="mt-0.5">
                                  <BranchBadge branch={customer.branch} />
                                </div>
                              )}
                            </td>

                            {/* PACKAGE */}
                            <td className="px-4 py-3">
                              {activePkg ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 text-xs font-medium
                                    bg-[#EEEDFE] text-[#3C3489] px-2 py-0.5 rounded-full">
                                    ✦ {tierLabel(activePkg.service?.tier ?? 'standard')}{' '}
                                    {activePkg.service?.duration_hours ?? 3}hr ×{' '}
                                    {activePkg.total_sessions}
                                  </span>
                                  <p className="text-xs text-zinc-400 mt-0.5">
                                    {activePkg.remaining_sessions}/{activePkg.total_sessions} remaining
                                  </p>
                                </div>
                              ) : (
                                <span className="text-xs text-zinc-300">—</span>
                              )}
                            </td>

                            {/* TOTAL SPENT */}
                            <td className="px-4 py-3 text-sm font-medium text-zinc-700">
                              {formatMMK(spentByCustomer[customer.id] ?? 0)}
                            </td>

                            {/* LAST VISIT */}
                            <td className="px-4 py-3 text-sm text-zinc-500">
                              {lastVisit ? formatDate(lastVisit) : <span className="text-zinc-300">—</span>}
                            </td>

                            {/* ⋯ menu */}
                            <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <RowMenu
                                items={[
                                  {
                                    label: 'View detail',
                                    icon: <Eye size={14} />,
                                    onClick: () => router.push(`/admin/customers/${customer.id}`),
                                  },
                                  {
                                    label: 'Edit',
                                    icon: <Pencil size={14} />,
                                    onClick: () => setEditCustomer(customer),
                                  },
                                  {
                                    label: 'Archive',
                                    icon: <Archive size={14} />,
                                    className: 'text-red-600',
                                    onClick: () => handleArchive(customer),
                                  },
                                ]}
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Create Modal */}
      {showModal && (
        <CreateCustomerModal
          onClose={() => setShowModal(false)}
          onCreated={() => { setShowModal(false); router.refresh() }}
        />
      )}

      {/* Edit Modal */}
      {editCustomer && (
        <EditCustomerModal
          customer={editCustomer}
          onClose={() => setEditCustomer(null)}
          onSaved={() => {
            setEditCustomer(null)
            router.refresh()
            showToast({ type: 'ok', msg: `${editCustomer.name} သိမ်းပြီးပါပြီ` })
          }}
        />
      )}
    </>
  )
}
