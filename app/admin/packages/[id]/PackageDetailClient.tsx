'use client'

import { useState, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, Copy, X, Package, User, Phone, RefreshCw, AlertTriangle, Pause, CircleX,
} from 'lucide-react'
import type { PackageDetailData, PackageDetailBooking } from './page'
import StatusBadge from '@/app/admin/components/StatusBadge'
import PackageCreateModal from '@/app/admin/packages/PackageCreateModal'
import NewBookingForm from '@/app/admin/components/NewBookingForm'
import { useToast } from '@/app/admin/components/ToastProvider'
import ConfirmDialog from '@/app/admin/components/ConfirmDialog'
import CancelPackageModal from '@/app/admin/components/CancelPackageModal'
import { cancelPackageAction, completeJobDetailAction, pausePackageAction, reactivatePackageAction } from '@/app/admin/actions'
import { formatDate, formatMMK, tierLabel, shiftToLabel } from '@/lib/admin-formatters'
import type { BookingStatus } from '@/types/database'

// ── Helpers (same logic as PackagesPageClient) ────────────────────────────────

function getDaysLeft(expiryDate: string): number {
  const expiry = new Date(expiryDate + 'T00:00:00')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.ceil((expiry.getTime() - today.getTime()) / 86400000)
}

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

// ── Lead worker name from assignments ─────────────────────────────────────────

function getLeadWorkerName(assignments: PackageDetailBooking['assignments']): string | null {
  if (!assignments || assignments.length === 0) return null
  const lead = assignments.find((a) => a.is_lead) ?? assignments[0]
  return lead?.worker?.name ?? null
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  pkg: PackageDetailData
  bookings: PackageDetailBooking[]
  addresses: any[]
  futureBookingsCount: number
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function PackageDetailClient({ pkg, bookings, addresses, futureBookingsCount }: Props) {
  const router = useRouter()
  const { showToast } = useToast()
  const [showRenewModal, setShowRenewModal] = useState(false)
  const [showBookingModal, setShowBookingModal] = useState(false)
  const [showPauseConfirm, setShowPauseConfirm] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [showReactivateConfirm, setShowReactivateConfirm] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [completingId, setCompletingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const handleCopyPhone = useCallback(async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone)
      showToast('ဖုန်းနံပါတ် ကူးပြီး', 'success')
    } catch {
      showToast('ကူးယူမရပါ', 'error')
    }
  }, [showToast])

  const handleComplete = async () => {
    if (!confirmId) return
    const idToComplete = confirmId
    setCompletingId(idToComplete)
    setConfirmId(null)
    try {
      await completeJobDetailAction(idToComplete)
      showToast('Booking completed', 'success')
      router.refresh()
    } catch (err: any) {
      showToast(err?.message ?? 'Something went wrong', 'error')
    } finally {
      setCompletingId(null)
    }
  }

  // ── Derived values ─────────────────────────────────────────────────────────
  const daysLeft = getDaysLeft(pkg.expiry_date)
  const isExpired = daysLeft <= 0
  const isExpiring = !isExpired && daysLeft <= 30
  const pct = pkg.total_sessions > 0 ? pkg.remaining_sessions / pkg.total_sessions : 0
  const barColor = pct > 0.5 ? 'bg-[#29b672]' : pct > 0.2 ? 'bg-amber-500' : 'bg-red-500'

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
  const isPackageActive = pkg.status === 'active'
  const canCreateSessionBooking = isPackageActive && !isExpired && (pkg.remaining_sessions ?? 0) > 0
  const sessionBookingDisabledReason =
    !isPackageActive
      ? 'Package active မဟုတ်ပါ'
      : isExpired
        ? 'Package active မဟုတ်ပါ'
        : (pkg.remaining_sessions ?? 0) <= 0
          ? 'Sessions ကုန်ပြီ'
          : ''

  async function handlePause() {
    try {
      setActionLoading(true)
      await pausePackageAction(pkg?.id)
      showToast('Package ရပ်ဆိုင်းပြီးပါပြီ', 'success')
      setShowPauseConfirm(false)
      router.refresh()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleCancel(reason: string, notes: string) {
    try {
      setActionLoading(true)
      const res = await cancelPackageAction(pkg?.id, reason, notes)
      if ((res?.cancelledBookingsCount ?? 0) > 0) {
        showToast(`Package ဖျက်သိမ်းပြီး booking ${res?.cancelledBookingsCount} ခု cancel ဖြစ်ပါပြီ`, 'success')
      } else {
        showToast('Package ဖျက်သိမ်းပြီးပါပြီ', 'success')
      }
      setShowCancelModal(false)
      router.refresh()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleReactivate() {
    try {
      setActionLoading(true)
      await reactivatePackageAction(pkg?.id)
      showToast('Package ပြန်ဖွင့်ပြီးပါပြီ', 'success')
      setShowReactivateConfirm(false)
      router.refresh()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error')
    } finally {
      setActionLoading(false)
    }
  }

  return (
    <>
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

        {/* Back + Title + Action buttons */}
        <div>
          <Link
            href="/admin/packages"
            className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800 transition-colors mb-3"
          >
            <ArrowLeft size={14} />
            Packages
          </Link>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="text-sm font-semibold text-zinc-700">Package Detail</div>
            <div className="flex items-center gap-2 shrink-0">
              {(pkg?.status === 'active' || pkg?.status === 'paused') && (
                <>
                  {/* Session Booking button */}
                  {canCreateSessionBooking ? (
                    <button
                      type="button"
                      onClick={() => setShowBookingModal(true)}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium
                        border border-[#29b672] text-[#29b672] bg-transparent rounded-lg
                        hover:bg-[#29b672]/5 transition-colors"
                    >
                      Session Booking တင်မည်
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title={sessionBookingDisabledReason || 'Session ကုန်ပါပြီ'}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium
                        border border-zinc-200 text-zinc-400 bg-transparent rounded-lg
                        cursor-not-allowed"
                    >
                      <AlertTriangle size={14} />
                      {sessionBookingDisabledReason || 'Session ကုန်ပါပြီ'}
                    </button>
                  )}
                </>
              )}
              {pkg?.status === 'active' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPauseConfirm(true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-amber-300 text-amber-700 bg-white rounded-lg hover:bg-amber-50 transition-colors"
                  >
                    <Pause size={14} />
                    ခေတ္တရပ်ဆိုင်းမည်
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCancelModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-red-300 text-red-700 bg-white rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <CircleX size={14} />
                    ဖျက်သိမ်းမည်
                  </button>
                </>
              )}
              {pkg?.status === 'paused' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowReactivateConfirm(true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[#29b672] hover:bg-[#24a062] text-white rounded-lg transition-colors"
                  >
                    <RefreshCw size={14} />
                    ပြန်ဖွင့်မည်
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCancelModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-red-300 text-red-700 bg-white rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <CircleX size={14} />
                    ဖျက်သိမ်းမည်
                  </button>
                </>
              )}
              {(pkg?.status === 'active' || pkg?.status === 'paused') && (
                <button
                  type="button"
                  onClick={() => setShowRenewModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold
                    bg-[#29b672] hover:bg-[#24a062] text-white rounded-lg transition-colors"
                >
                  <RefreshCw size={14} />
                  Package သက်တမ်းတိုး
                </button>
              )}
            </div>
          </div>
        </div>

        {pkg?.status === 'cancelled' && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm text-red-700">
              ဖျက်သိမ်းခဲ့သည် — {pkg?.cancel_reason ?? '—'} — {pkg?.cancelled_at ? formatDate(pkg.cancelled_at) : '—'}
            </p>
            {pkg?.cancel_notes && (
              <p className="text-xs text-zinc-500 mt-1">{pkg.cancel_notes}</p>
            )}
          </div>
        )}

        {/* ── A) Summary Card ─────────────────────────────────────────────── */}
        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-4 space-y-2">
          {/* Row 1: Customer name + phone */}
          <div>
            <p className="text-2xl font-bold text-gray-900">{pkg.customer?.name ?? '—'}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <p className="text-base text-gray-600">{pkg.customer?.phone ?? '—'}</p>
              {pkg.customer?.phone && (
                <button
                  type="button"
                  onClick={() => void handleCopyPhone(pkg.customer?.phone ?? '')}
                  className="p-1 rounded hover:bg-zinc-100 text-zinc-400 hover:text-zinc-600 transition-colors"
                  aria-label="Copy phone"
                >
                  <Copy size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Address info */}
          {addresses?.[0] ? (
            <div className="text-sm text-gray-600 mt-1">
              <p>{addresses[0].label ? addresses[0].label + ' — ' : ''}{addresses[0].address || ''}{addresses[0].township ? ', ' + addresses[0].township : ''}</p>
              {(addresses[0].nearest_bus_stop || addresses[0].landmark) && (
                <p className="text-gray-400 mt-0.5">
                  {addresses[0].nearest_bus_stop ? 'Bus Stop: ' + addresses[0].nearest_bus_stop : ''}
                  {addresses[0].nearest_bus_stop && addresses[0].landmark ? ' | ' : ''}
                  {addresses[0].landmark ? 'Landmark: ' + addresses[0].landmark : ''}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-400 mt-1">လိပ်စာ မရှိသေးပါ</p>
          )}

          {/* Row 3: Package name + badge + price */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <p className="text-lg font-medium text-gray-600 truncate">{pkg.package_name}</p>
              <PackageStatusBadge status={pkg.status} />
            </div>
            <p className="text-sm font-semibold text-zinc-700 shrink-0">{formatMMK(pkg.price_paid ?? pkg.total_amount)}</p>
          </div>

          {/* Row 4: Date and sessions */}
          <div className="text-xs text-zinc-500 flex items-center gap-2 flex-wrap">
            <span>ဝယ်သည့်ရက်: {formatDate(pkg.purchase_date)}</span>
            <span className="text-zinc-300">|</span>
            <span>ကုန်ဆုံးရက်: {formatDate(pkg.expiry_date)}</span>
            <span className="text-zinc-300">|</span>
            <span>{expiryText}</span>
            <span className="text-zinc-300">|</span>
            <span>Sessions {pkg.used_sessions}/{pkg.total_sessions}</span>
          </div>

        </div>

        {/* ── B) Session Progress ──────────────────────────────────────────── */}
        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
          <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-4">Session Usage</h2>
          <div className="flex items-center justify-between mb-2">
            <span className="text-2xl font-bold text-zinc-900 tabular-nums">
              {pkg.remaining_sessions}
              <span className="text-base font-normal text-zinc-400">/{pkg.total_sessions}</span>
            </span>
            <span className="text-sm text-zinc-500">remaining</span>
          </div>
          <div className="h-3 rounded-full bg-zinc-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${barColor}`}
              style={{ width: `${Math.max(pct * 100, 0)}%` }}
            />
          </div>
          <div className="flex justify-between mt-2 text-xs text-zinc-400">
            <span>{pkg.used_sessions} used</span>
            <span>{pkg.total_sessions} total</span>
          </div>
        </div>

        {/* ── C) Session Booking History ───────────────────────────────────── */}
        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-100">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">Session Bookings</h2>
          </div>

          {bookings.length === 0 ? (
            <div className="py-12 flex flex-col items-center gap-2 text-center">
              <Package size={28} className="text-zinc-200" />
              <p className="text-sm text-zinc-400">session booking မရှိသေးပါ</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-zinc-100 bg-zinc-50">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Booking #
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      ရက်
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Shift
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Worker
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Status
                    </th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => {
                    const workerName = getLeadWorkerName(b.assignments)
                    return (
                      <tr
                        key={b.id}
                        className="border-b border-zinc-100 last:border-0 hover:bg-[#f0faf4] transition-colors"
                      >
                        <td className="px-5 py-3">
                          <Link
                            href={`/admin/bookings/${b.id}`}
                            className="font-mono text-sm text-[#29b672] hover:text-[#24a062] hover:underline"
                          >
                            {b.booking_number}
                          </Link>
                        </td>
                        <td className="px-5 py-3 text-sm text-zinc-700">
                          {formatDate(b.service_date)}
                        </td>
                        <td className="px-5 py-3 text-sm text-zinc-600">
                          {b.shift === 'morning' ? 'မနက်' : 'နေ့လည်'}
                          <span className="text-xs text-zinc-400 ml-1">
                            ({b.shift === 'morning' ? '9–12' : '2–5'})
                          </span>
                        </td>
                        <td className="px-5 py-3 text-sm text-zinc-700">
                          {workerName ?? <span className="text-zinc-300">—</span>}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge status={b.status as BookingStatus} />
                        </td>
                        <td className="px-5 py-3">
                          {b?.status !== 'completed' && b?.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={completingId === b?.id}
                              onClick={() => setConfirmId(b?.id ?? null)}
                              className="px-3 py-1 text-xs rounded-lg bg-[#29b672] 
                 hover:bg-[#24a062] text-white 
                 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {completingId === b?.id ? 'Saving...' : 'Complete'}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>

    {/* Renew modal — customer pre-selected */}
    {showRenewModal && pkg.customer && (
      <PackageCreateModal
        onClose={() => setShowRenewModal(false)}
        onCreated={() => {
          setShowRenewModal(false)
          router.refresh()
        }}
        initialCustomer={{
          id: pkg.customer.id,
          name: pkg.customer.name,
          phone: pkg.customer.phone,
        }}
      />
    )}
    {/* Session Booking modal — package context pre-selected */}
    {showBookingModal && (
      <div
        className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) setShowBookingModal(false)
        }}
      >
        <div className="flex min-h-full items-start justify-center px-4 py-8">
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
              <div>
                <h2 className="text-base font-semibold text-gray-900">Session Booking တင်မည်</h2>
                <p className="text-xs text-violet-700 mt-0.5">
                  Package Session — {pkg?.remaining_sessions ?? 0} sessions ကျန်
                </p>
              </div>
              <button
                onClick={() => setShowBookingModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-6 py-6">
              <NewBookingForm
                onClose={() => setShowBookingModal(false)}
                onSuccess={() => setShowBookingModal(false)}
                onBookingCreated={() => {
                  try {
                    setShowBookingModal(false)
                    showToast('Session booking တင်ပြီးပါပြီ', 'success')
                    router.refresh()
                  } catch {
                    console.log('Session booking created')
                  }
                }}
                initialCustomerId={pkg?.customer?.id}
                initialPackageId={pkg?.id}
              />
            </div>
          </div>
        </div>
      </div>
    )}
    {confirmId && (
      <ConfirmDialog
        title="Booking Complete"
        message="Booking ကို Complete အဖြစ် မှတ်မလား?"
        confirmLabel="Complete"
        variant="default"
        onConfirm={handleComplete}
        onCancel={() => setConfirmId(null)}
      />
    )}
    {showPauseConfirm && (
      <ConfirmDialog
        title="Package ရပ်ဆိုင်းမည်"
        message={`ဒီ package ကို ခေတ္တရပ်ဆိုင်းမှာ သေချာပါသလား? Session ${pkg?.remaining_sessions ?? 0} ခု ကျန်ရှိပါသေးတယ်။ လက်ရှိ booking တွေကတော့ ဆက်လုပ်ဆောင်ပါမယ်။`}
        confirmLabel={actionLoading ? 'လုပ်ဆောင်နေသည်...' : 'အတည်ပြုမည်'}
        onConfirm={() => void handlePause()}
        onCancel={() => setShowPauseConfirm(false)}
      />
    )}
    <CancelPackageModal
      open={showCancelModal}
      onClose={() => setShowCancelModal(false)}
      onConfirm={handleCancel}
      remainingSessions={Number(pkg?.remaining_sessions ?? 0)}
      futureBookingsCount={futureBookingsCount}
      loading={actionLoading}
    />
    {showReactivateConfirm && (
      <ConfirmDialog
        title="Package ပြန်ဖွင့်မည်"
        message="ဒီ package ကို ပြန်ဖွင့်မှာ သေချာပါသလား?"
        confirmLabel={actionLoading ? 'လုပ်ဆောင်နေသည်...' : 'အတည်ပြုမည်'}
        onConfirm={() => void handleReactivate()}
        onCancel={() => setShowReactivateConfirm(false)}
      />
    )}
    </>
  )
}
