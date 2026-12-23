'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Wallet } from 'lucide-react'
import ConfirmDialog from '@/app/admin/components/ConfirmDialog'
import { useToast } from '@/app/admin/components/ToastProvider'
import { formatMMK } from '@/lib/admin-formatters'
import { approvePayrollAction, generatePayrollAction, markPayrollPaidAction } from './actions'

type PayrollRow = {
  id: string
  worker_id: string
  week_start: string
  week_end: string
  total_shifts: number
  total_hours: number
  base_pay: number
  overtime_pay: number
  travel_allowance: number
  bonus: number
  fines: number
  deductions: number
  total_pay: number
  avg_rating: number
  status: 'pending' | 'approved' | 'paid'
  payment_method: string | null
  payment_ref: string | null
  paid_at: string | null
  worker?: {
    id?: string
    name?: string
    payment_method?: 'KBZPay' | 'WavePay' | 'CB Pay' | 'Bank' | null
    payment_account?: string | null
  } | null
}

const PAYMENT_METHODS = ['KBZPay', 'WavePay', 'CB Pay', 'Bank']

function weekEndFromStart(weekStart: string) {
  const d = new Date(`${weekStart}T00:00:00`)
  d.setDate(d.getDate() + 6)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function normalizeToMonday(dateStr: string) {
  const d = new Date(`${dateStr}T00:00:00`)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-xl border border-l-4 border-l-[#29b672] p-4 bg-white border-gray-100">
      <p className="text-xs font-medium text-gray-400 tracking-wide">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  )
}

export default function PayrollClient({
  initialWeekStart,
  initialRows,
}: {
  initialWeekStart: string
  initialRows: PayrollRow[]
}) {
  const router = useRouter()
  const { showToast } = useToast()
  const [weekStart, setWeekStart] = useState(initialWeekStart)
  const [tab, setTab] = useState<'all' | 'pending' | 'approved' | 'paid'>('all')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [payTarget, setPayTarget] = useState<PayrollRow | null>(null)
  const [paymentMethod, setPaymentMethod] = useState('KBZPay')
  const [paymentRef, setPaymentRef] = useState('')
  const [isPending, startTransition] = useTransition()

  const rows = initialRows ?? []
  const weekEnd = weekEndFromStart(weekStart)

  const filtered = useMemo(() => {
    if (tab === 'all') return rows
    return rows.filter((r) => r?.status === tab)
  }, [rows, tab])

  const stats = useMemo(() => {
    const totalWorkers = rows.length
    const totalPay = rows.reduce((sum, r) => sum + Number(r?.total_pay ?? 0), 0)
    const pending = rows.filter((r) => r?.status === 'pending').length
    const paid = rows.filter((r) => r?.status === 'paid').length
    return { totalWorkers, totalPay, pending, paid }
  }, [rows])

  function reloadWeek(nextWeekStart: string) {
    router.push(`/admin/payroll?week_start=${nextWeekStart}`)
  }

  function handleGenerate() {
    startTransition(async () => {
      try {
        const res = await generatePayrollAction(weekStart)
        showToast(`Payroll generated (${res?.generated ?? 0} workers)`, 'success')
        reloadWeek(weekStart)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Generate failed', 'error')
      }
    })
  }

  function handleApprove(payrollId: string) {
    startTransition(async () => {
      try {
        await approvePayrollAction(payrollId)
        showToast('Payroll approved', 'success')
        reloadWeek(weekStart)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Approve failed', 'error')
      } finally {
        setPendingId(null)
      }
    })
  }

  function handleMarkPaid() {
    if (!payTarget?.id) return
    startTransition(async () => {
      try {
        await markPayrollPaidAction(payTarget.id, paymentMethod, paymentRef)
        showToast('Payroll marked as paid', 'success')
        setPayTarget(null)
        setPaymentRef('')
        reloadWeek(weekStart)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Paid update failed', 'error')
      }
    })
  }

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 flex items-center gap-2">
            <Wallet size={18} className="text-[#29b672]" />
            Payroll
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">Weekly payroll management</p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label className="block text-xs text-zinc-500 mb-1">Week (Mon)</label>
            <input
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(normalizeToMonday(e.target.value))}
              className="px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => reloadWeek(weekStart)}
            className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white hover:bg-zinc-50"
          >
            View Week
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isPending}
            className="px-4 py-2 text-sm font-semibold bg-[#29b672] text-white rounded-lg hover:bg-[#24a062] disabled:opacity-60 flex items-center gap-1.5"
          >
            {isPending && <Loader2 size={13} className="animate-spin" />}
            Generate Payroll
          </button>
        </div>
      </div>

      <div className="text-xs text-zinc-500">
        Week range: <span className="font-medium text-zinc-700">{weekStart}</span> to{' '}
        <span className="font-medium text-zinc-700">{weekEnd}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Workers" value={stats.totalWorkers} sub="ဒီအပတ် payroll" />
        <StatCard label="Total Pay" value={formatMMK(stats.totalPay)} sub="စုစုပေါင်း" />
        <StatCard label="Pending" value={stats.pending} sub="Approve လိုအပ်" />
        <StatCard label="Paid" value={stats.paid} sub="ပေးချေပြီး" />
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {(['all', 'pending', 'approved', 'paid'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              tab === k
                ? 'bg-[#29b672] text-white'
                : 'border border-zinc-200 text-zinc-600 hover:border-[#29b672] hover:text-[#29b672]'
            }`}
          >
            {k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-100 text-xs text-zinc-500 uppercase tracking-wide">
                <th className="text-left px-4 py-3 font-semibold">Worker</th>
                <th className="text-right px-3 py-3 font-semibold">Shifts</th>
                <th className="text-right px-3 py-3 font-semibold">Hours</th>
                <th className="text-right px-3 py-3 font-semibold">Base</th>
                <th className="text-right px-3 py-3 font-semibold">OT</th>
                <th className="text-right px-3 py-3 font-semibold">Travel</th>
                <th className="text-right px-3 py-3 font-semibold">Bonus</th>
                <th className="text-right px-3 py-3 font-semibold">Fines</th>
                <th className="text-right px-3 py-3 font-semibold">Total</th>
                <th className="text-right px-3 py-3 font-semibold">Avg Rating</th>
                <th className="text-left px-3 py-3 font-semibold">Worker Payment</th>
                <th className="text-left px-3 py-3 font-semibold">Status</th>
                <th className="text-left px-3 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={13} className="px-4 py-10 text-center text-zinc-400">No payroll rows</td>
                </tr>
              )}
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3 font-medium text-zinc-900">{r?.worker?.name ?? '—'}</td>
                  <td className="px-3 py-3 text-right">{r?.total_shifts ?? 0}</td>
                  <td className="px-3 py-3 text-right">{Number(r?.total_hours ?? 0).toFixed(1)}</td>
                  <td className="px-3 py-3 text-right">{formatMMK(Number(r?.base_pay ?? 0))}</td>
                  <td className="px-3 py-3 text-right">{formatMMK(Number(r?.overtime_pay ?? 0))}</td>
                  <td className="px-3 py-3 text-right">{formatMMK(Number(r?.travel_allowance ?? 0))}</td>
                  <td className="px-3 py-3 text-right">{formatMMK(Number(r?.bonus ?? 0))}</td>
                  <td className="px-3 py-3 text-right">{formatMMK(Number(r?.fines ?? 0))}</td>
                  <td className="px-3 py-3 text-right font-semibold text-zinc-900">{formatMMK(Number(r?.total_pay ?? 0))}</td>
                  <td className="px-3 py-3 text-right">{Number(r?.avg_rating ?? 0).toFixed(2)}</td>
                  <td className="px-3 py-3 text-xs text-zinc-700">
                    {r?.worker?.payment_method ?? '—'}{r?.worker?.payment_account ? ` — ${r.worker.payment_account}` : ''}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex px-2.5 py-0.5 text-xs rounded-full border ${
                      r?.status === 'paid'
                        ? 'bg-green-50 text-green-700 border-green-200'
                        : r?.status === 'approved'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {r?.status ?? 'pending'}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      {r?.status === 'pending' && (
                        <button
                          onClick={() => setPendingId(r.id)}
                          className="px-2.5 py-1 text-xs rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                        >
                          Approve
                        </button>
                      )}
                      {r?.status === 'approved' && (
                        <button
                          onClick={() => setPayTarget(r)}
                          className="px-2.5 py-1 text-xs rounded border border-green-200 bg-green-50 text-green-700 hover:bg-green-100"
                        >
                          Paid
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pendingId && (
        <ConfirmDialog
          title="Approve Payroll"
          message="ဒီ payroll row ကို approve လုပ်မှာ သေချာပါသလား?"
          confirmLabel="Approve"
          onCancel={() => setPendingId(null)}
          onConfirm={() => handleApprove(pendingId)}
        />
      )}

      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-md mx-4 bg-white rounded-xl border border-zinc-200 shadow-xl">
            <div className="px-5 py-4 border-b border-zinc-100">
              <h3 className="text-base font-semibold text-zinc-900">Payroll Paid</h3>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Payment method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-1">Reference</label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                  placeholder="TXN-XXXX"
                />
              </div>
            </div>
            <div className="px-5 py-4 border-t border-zinc-100 flex items-center justify-end gap-2">
              <button
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-sm border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                onClick={handleMarkPaid}
                disabled={isPending}
                className="px-4 py-2 text-sm bg-[#29b672] text-white rounded-lg hover:bg-[#24a062] disabled:opacity-60"
              >
                {isPending ? 'Saving...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
