'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Calendar,
  ChevronLeft,
  CheckCircle2,
  Copy,
  Clock,
  MapPin,
  User,
  Phone,
  Loader2,
  ChevronDown,
  AlertTriangle,
  type LucideIcon,
} from 'lucide-react'
import {
  getBookingByIdAction,
  getActiveWorkersAction,
  assignWorkerDetailAction,
  acceptWorkerAssignmentAction,
  rejectWorkerAssignmentAction,
  startJobAction,
  completeJobDetailAction,
  completeJobWithRatingAction,
  getCompletionContextAction,
  markWorkerArrivedAction,
  markWorkerNoShowAction,
  submitComplaintAction,
  cancelBookingDetailAction,
  getCustomerAddresses,
  getBookingAddonsAction,
  markWorkerSmsSentAction,
  markCustomerSmsSentAction,
} from '../../actions'
import type { BookingDetailRow, ActiveWorker, BookingAddonRow } from '../../actions'
import type { BookingStatus } from '@/types/database'
import { formatDateLong, formatMMK, shiftToLabel, tierLabel } from '@/lib/admin-formatters'
import { renderWorkerSMS, renderCustomerSMS, renderSurveySMS } from '@/lib/sms-templates'
import { bookingDirections } from '@/lib/osm-directions'
import { OPS_PHONES } from '@/lib/ops-config'
import StatusBadge from '@/app/admin/components/StatusBadge'
import PaymentSlip from '@/app/admin/components/PaymentSlip'
import PaymentConfirmCard from '@/app/admin/components/PaymentConfirmCard'
import CompleteRatingModal from '@/app/admin/components/CompleteRatingModal'
import { useToast } from '@/app/admin/components/ToastProvider'
import ConfirmDialog from '@/app/admin/components/ConfirmDialog'
import ComplaintModal from '@/app/admin/components/ComplaintModal'
import SmsConfirmModal from './SmsConfirmModal'
import {
  markSurveySmsSentAction,
  getFeedbackForBookingAction,
} from '../../actions'
import { renderOrderFeedbackSMS } from '@/lib/sms-templates'

// ── Info Row ──────────────────────────────────────────────────────────────────

function InfoRow({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: React.ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-zinc-100 last:border-0">
      {Icon && <Icon size={14} className="text-zinc-400 mt-0.5 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="text-xs text-zinc-400">{label}</p>
        <div className="text-sm text-zinc-800 mt-0.5">{value}</div>
      </div>
    </div>
  )
}

function SmsBlock({
  type,
  label,
  copyLabel,
  previewText,
  sentStatus,
  sentAt,
  disabled,
  disabledReason,
  copying,
  onCopy,
}: {
  type: 'worker' | 'customer' | 'survey'
  label: string
  copyLabel: string
  previewText: string
  sentStatus: boolean | null | undefined
  sentAt: string | null | undefined
  disabled?: boolean
  disabledReason?: string
  copying?: boolean
  onCopy: () => Promise<void>
}) {
  const sentAtLabel = sentAt
    ? new Date(sentAt).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  return (
    <div className="rounded-lg border border-zinc-200 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-medium text-zinc-800">{label}</p>
        {sentStatus ? (
          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">
            <CheckCircle2 size={12} />
            Sent at {sentAtLabel ?? '—'}
          </span>
        ) : (
          <span className="text-xs text-zinc-400 uppercase">{type}</span>
        )}
      </div>

      <div className="max-h-48 overflow-auto rounded-lg border border-zinc-100 bg-zinc-50 p-3 font-mono text-[12px] leading-5 whitespace-pre-wrap text-zinc-700">
        {previewText || 'SMS preview unavailable'}
      </div>

      <div className="flex items-center justify-between gap-2">
        {disabled && disabledReason ? (
          <p className="text-xs text-zinc-400">{disabledReason}</p>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={disabled || copying}
          onClick={() => void onCopy()}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {copying ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
          {copyLabel}
        </button>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

const CANCEL_ERROR_MESSAGES: Record<
  'rls_denied' | 'booking_not_found' | 'already_cancelled' | 'timeout' | 'unknown',
  string
> = {
  rls_denied: 'ခွင့်ပြုချက်မရှိပါ။ Admin ကို ဆက်သွယ်ပါ။',
  booking_not_found: 'Booking မတွေ့ပါ။ Refresh ပြီး ပြန်စမ်းပါ။',
  already_cancelled: 'ဤ booking ကို ဖျက်ပြီးဖြစ်ပါသည်။',
  timeout: 'Server နှေးနေပါသည်။ ၁ မိနစ်စောင့်ပြီး ပြန်စမ်းပါ။',
  unknown: 'အမှားတစ်ခုဖြစ်ပွား။ ပြန်စမ်းပါ။',
}

export default function BookingDetailPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string

  const [booking, setBooking] = useState<BookingDetailRow | null>(null)
  const [workers, setWorkers] = useState<ActiveWorker[]>([])
  const [addressLabel, setAddressLabel] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [showWorkerPicker, setShowWorkerPicker] = useState(false)
  const [cancelTypeChoice, setCancelTypeChoice] = useState<'advance' | 'urgent'>('advance')
  const [showRatingModal, setShowRatingModal] = useState(false)
  const [ratingLoading, setRatingLoading] = useState(false)
  const [scheduledHours, setScheduledHours] = useState(3)
  const [showNoShowConfirm, setShowNoShowConfirm] = useState(false)
  const [showComplaintModal, setShowComplaintModal] = useState(false)
  const [bookingAddons, setBookingAddons] = useState<BookingAddonRow[]>([])
  const [smsModalType, setSmsModalType] = useState<'worker' | 'customer' | null>(null)
  const [copyingSms, setCopyingSms] = useState<'worker' | 'customer' | 'survey' | null>(null)
  const [feedback, setFeedback] = useState<any>(null)
  const [showSurveyModal, setShowSurveyModal] = useState(false)
  const { showToast } = useToast()

  const loadData = useCallback(async () => {
    try {
      const [b, ws, adds, fbResult] = await Promise.all([
        getBookingByIdAction(id),
        getActiveWorkersAction(),
        getBookingAddonsAction(id),
        getFeedbackForBookingAction(id),
      ])
      setBooking(b)
      setWorkers(ws)
      setBookingAddons(b ? adds : [])
      if (fbResult.success) setFeedback(fbResult.data)
      if (b?.customer_id) {
        const addrs = await getCustomerAddresses(b.customer_id)
        const defaultAddr = addrs.find((a) => a?.address === b?.customer?.address && a?.township === b?.customer?.township)
        setAddressLabel(defaultAddr?.label ?? null)
      }
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Active assignment: offered or accepted (not rejected/completed)
  const activeAssignment =
    booking?.assignments?.find(
      (a) =>
        a?.assignment_status === 'offered' ||
        a?.assignment_status === 'accepted' ||
        a?.assignment_status === 'no_show'
    ) ?? null

  async function runAction(key: string, fn: () => Promise<void>) {
    setActionLoading(key)
    setErrorMsg('')
    try {
      await fn()
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setActionLoading(null)
    }
  }

  async function handleCancelBooking(ct: 'advance' | 'urgent' | undefined) {
    if (!booking?.id) return
    setActionLoading('cancel')
    setErrorMsg('')
    try {
      const result = await cancelBookingDetailAction(booking.id, ct)
      if (!result.ok) {
        setErrorMsg(CANCEL_ERROR_MESSAGES[result.code])
        // Modal stays closed (confirm step already dismissed); button remains for retry.
        return
      }
      const fee = result.cancellation_fee
      const successMsg = fee === 0
        ? 'ဖျက်ပြီး'
        : `ဖျက်ပြီး — ဖျက်ခ ${fee.toLocaleString()} ကျပ်`
      showToast(successMsg, 'success')
      router.refresh()
      await loadData()
    } catch (err) {
      console.error('[handleCancelBooking] failed:', err)
      setErrorMsg(err instanceof Error ? err.message : CANCEL_ERROR_MESSAGES.unknown)
    } finally {
      setActionLoading(null)
    }
  }

  async function handleCompleteWithRating() {
    if (!booking?.id) return
    setActionLoading('complete')
    setErrorMsg('')
    try {
      const ctx = await getCompletionContextAction(booking.id)
      if (!ctx?.hasWorker || !ctx?.workerId) {
        await completeJobDetailAction(booking.id)
        await loadData()
        return
      }
      setScheduledHours(Number(ctx?.scheduledHours ?? booking?.service?.duration_hours ?? 3) || 3)
      setShowRatingModal(true)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setActionLoading(null)
    }
  }

  async function submitRating(payload: {
    rating: number
    actual_hours: number
    overtime_hours: number
    supply_pickup: boolean
    notes: string
  }) {
    if (!booking?.id) return
    setRatingLoading(true)
    setErrorMsg('')
    try {
      const result = await completeJobWithRatingAction(booking.id, payload)
      if (result?.lowRatingAlert) {
        showToast('⚠️ Manager သို့ အကြောင်းကြားပြီးပါပြီ', 'info')
      }
      if (result?.streakBonusApplied) {
        showToast('🎉 Streak Bonus 5,000 ks ရရှိပါပြီ', 'success')
      }
      setShowRatingModal(false)
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setRatingLoading(false)
    }
  }

  // ── Loading state ───────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6 animate-pulse">
        <div className="space-y-3"><div className="h-4 w-24 rounded bg-zinc-100" /><div className="h-7 w-48 rounded bg-zinc-200" /></div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-48 rounded-xl border border-zinc-200 bg-white" />)}</div>
          <div className="h-72 rounded-xl border border-zinc-200 bg-white" />
        </div>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-20 text-center">
        <p className="text-zinc-500 text-sm">Booking မတွေ့ပါ</p>
        <Link
          href="/admin"
          className="mt-4 inline-block text-sm text-zinc-600 underline underline-offset-2"
        >
          Dashboard သို့ ပြန်သွားမည်
        </Link>
      </div>
    )
  }

  const { status } = booking
  const isFinal = status === 'completed' || status === 'cancelled'
  const canCancel = !isFinal
  const cashOnArrival = booking?.telegram_payment_method === 'Cash'
  const paymentBlocked = !booking.payment_confirmed_at && !cashOnArrival
  const smsComplete = !!booking?.worker_sms_sent && !!booking?.customer_sms_sent
  const canComplete = booking?.status !== 'completed' && booking?.status !== 'cancelled' && smsComplete
  const addonSummary = bookingAddons.map((a) => ({ addon_name: a.addon_name, quantity: a.quantity }))
  const directions = bookingDirections(booking.location_lat, booking.location_lng)
  const serviceDateDisplay = `${formatDateLong(booking.service_date)} — ${shiftToLabel(booking.shift)}`
  const serviceTierDisplay = `${tierLabel(booking.service?.tier ?? 'standard')} ${booking.service?.duration_hours ?? 3}hr · ${booking.team_size ?? 1} ယောက်`
  const workerSmsText = renderWorkerSMS({
    order_number: booking.booking_number ?? booking.id.slice(0, 8),
    service_date_display: serviceDateDisplay,
    service_tier_display: serviceTierDisplay,
    addons: addonSummary,
    customer_name: booking.customer?.name ?? '—',
    customer_phone: booking.customer?.phone ?? '—',
    address: booking.customer?.address ?? '—',
  })
  const customerSmsText = renderCustomerSMS({
    order_number: booking.booking_number ?? booking.id.slice(0, 8),
    service_date_display: serviceDateDisplay,
    service_tier_display: serviceTierDisplay,
    addons: addonSummary,
    worker_name: activeAssignment?.worker?.name ?? '—',
    ops_contact_1: OPS_PHONES.primary,
    ops_contact_2: OPS_PHONES.secondary,
    cancel_fee_amount: 20000,
  })
  const surveySmsText = renderSurveySMS({
    order_number: booking.booking_number ?? booking.id.slice(0, 8),
    worker_name: activeAssignment?.worker?.name ?? 'အကူ',
  })

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="mb-4">
        <Link
          href="/admin/bookings"
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ChevronLeft className="size-4" />
          <span>Bookings</span>
        </Link>
        <h1 className="text-xl font-semibold mt-2">{booking.booking_number}</h1>
      </div>

      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs text-zinc-400">
            Created{' '}
            {new Date(booking.created_at).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-600 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Left: info cards (2/3) ── */}
        <div className="lg:col-span-2 space-y-4">
          {/* Booking Info */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-1">
              Booking Info
            </h2>
            <InfoRow
              label="ရက်နှင့် Shift (Date & Shift)"
              value={`${formatDateLong(booking.service_date)} — ${shiftToLabel(booking.shift)}`}
              icon={Calendar}
            />
            <InfoRow
              label="ဝန်ဆောင်မှု (Service)"
              value={
                <>
                  {booking.service?.name ?? '—'}
                  <span className="text-zinc-400 ml-2 text-xs">
                    {booking.service?.duration_hours}hr
                    {' · '}
                    {tierLabel(booking.service?.tier ?? 'standard')}
                    {booking.team_size > 1 && ` · ${booking.team_size}-person`}
                  </span>
                </>
              }
              icon={Clock}
            />
            <InfoRow
              label="Branch"
              value={<span className="capitalize">{booking.branch}</span>}
              icon={MapPin}
            />
            {booking.special_notes && (
              <InfoRow label="မှတ်ချက် (Notes)" value={booking.special_notes} />
            )}
          </div>

          {/* Customer Info */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-1">
              Customer Info
            </h2>
            {booking.customer ? (
              <>
                <InfoRow label="အမည် (Name)" value={booking.customer.name} icon={User} />
                <InfoRow label="ဖုန်း (Phone)" value={booking.customer.phone} icon={Phone} />
                {booking.customer.township && (
                  <InfoRow
                    label="မြို့နယ် (Township)"
                    value={booking.customer.township}
                    icon={MapPin}
                  />
                )}
                {!booking.bus_stop_name && booking.customer.bus_stop && (
                  <InfoRow label="ကားမှတ်တိုင်" value={booking.customer.bus_stop} icon={MapPin} />
                )}
                {booking.customer.address && (
                  <InfoRow
                    label="လိပ်စာ (Address)"
                    icon={MapPin}
                    value={
                      <span className="flex items-center gap-2 flex-wrap">
                        {addressLabel && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {addressLabel}
                          </span>
                        )}
                        {booking.customer.address}
                      </span>
                    }
                  />
                )}
              </>
            ) : (
              <p className="text-sm text-zinc-400 py-2">Customer info not found</p>
            )}
          </div>

          {(booking.bus_stop_name || booking.location_source || directions) && <section className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
            <h2 className="text-xs font-semibold text-zinc-400 uppercase">နေရာအချက်အလက်</h2>
            {booking.bus_stop_name && <InfoRow label="ကားမှတ်တိုင်" value={booking.bus_stop_name} icon={MapPin} />}
            {booking.location_source && <InfoRow label="Location source" value={<span className="rounded bg-green-50 px-2 py-1 text-green-700">{booking.location_source}</span>} />}
            {directions && <a className="text-blue-700 underline" target="_blank" rel="noopener noreferrer" href={directions.url}>🗺️ OSM ဖြင့် လမ်းကြောင်းကြည့်မည်</a>}
          </section>}

          {/* Fee Breakdown */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">
              Fee Breakdown
            </h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-zinc-500">Service fee</span>
                <span className="text-zinc-800">{formatMMK(booking.base_price)}</span>
              </div>
              {(booking.addons_total ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Add-ons</span>
                  <span className="text-zinc-800">{formatMMK(booking.addons_total)}</span>
                </div>
              )}
              {bookingAddons.length > 0 && (
                <InfoRow
                  label="ရွေးထားတဲ့ အပိုပစ္စည်း"
                  value={
                    <div className="space-y-0.5">
                      {bookingAddons.map((a) => (
                        <div key={a.id} className="text-sm">
                          {a.addon_name} — {formatMMK(a.addon_price)}
                        </div>
                      ))}
                    </div>
                  }
                />
              )}
              {(booking.urgent_fee ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Urgent fee</span>
                  <span className="text-zinc-800">{formatMMK(booking.urgent_fee)}</span>
                </div>
              )}
              {(booking.holiday_fee ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Holiday fee</span>
                  <span className="text-zinc-800">{formatMMK(booking.holiday_fee)}</span>
                </div>
              )}
              {(booking.discount ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Discount</span>
                  <span className="text-green-600">−{formatMMK(booking.discount)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-zinc-100 flex justify-between font-semibold">
                <span className="text-zinc-700">Total</span>
                <span className="text-zinc-900">{formatMMK(booking.total_price)}</span>
              </div>
              {(booking.cancellation_fee ?? 0) > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Cancellation fee</span>
                  <span>{formatMMK(booking.cancellation_fee)}</span>
                </div>
              )}
            </div>
          </div>

          <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-xs font-semibold text-zinc-500">ငွေပေးချေနည်း / ပြေစာ</h2>
            <PaymentSlip method={booking?.telegram_payment_method ?? booking?.payment_channel}
              slipUrl={booking?.slipUrl} slipUnavailable={booking?.slipUnavailable} />
          </section>
          <PaymentConfirmCard
            selectedMethod={booking?.telegram_payment_method}
            bookingId={booking.id}
            totalPrice={booking.total_price}
            paymentConfirmedAt={booking.payment_confirmed_at ?? null}
            paymentChannel={booking.payment_channel ?? null}
            paymentRef={booking.payment_ref ?? null}
            onConfirmed={loadData}
          />
        </div>

        {/* ── Right: actions + worker (1/3) ── */}
        <div className="space-y-4">
          <div className="mt-6 bg-white border border-zinc-200 rounded-lg p-4 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-800">SMS Templates</h2>

            <SmsBlock
              type="customer"
              disabled={!booking}
              label="Customer SMS"
              copyLabel="Copy Customer SMS"
              sentStatus={booking?.customer_sms_sent}
              sentAt={booking?.customer_sms_sent_at}
              previewText={customerSmsText}
              copying={copyingSms === 'customer'}
              onCopy={async () => {
                try {
                  setCopyingSms('customer')
                  await navigator.clipboard.writeText(customerSmsText)
                  setSmsModalType('customer')
                  showToast('Customer SMS copied', 'success')
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Copy failed', 'error')
                } finally {
                  setCopyingSms(null)
                }
              }}
            />

            <SmsBlock
              type="worker"
              disabled={!activeAssignment}
              disabledReason="Worker assign မပြီးသေး"
              label="Worker SMS"
              copyLabel="Copy Worker SMS"
              sentStatus={booking?.worker_sms_sent}
              sentAt={booking?.worker_sms_sent_at}
              previewText={workerSmsText}
              copying={copyingSms === 'worker'}
              onCopy={async () => {
                try {
                  setCopyingSms('worker')
                  await navigator.clipboard.writeText(workerSmsText)
                  setSmsModalType('worker')
                  showToast('Worker SMS copied', 'success')
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Copy failed', 'error')
                } finally {
                  setCopyingSms(null)
                }
              }}
            />

            {booking?.status === 'completed' && (
              <SmsBlock
                type="survey"
                disabled={!booking}
                label="Survey SMS"
                copyLabel="Copy Survey SMS"
                sentStatus={null}
                sentAt={null}
                previewText={surveySmsText}
                copying={copyingSms === 'survey'}
                onCopy={async () => {
                  try {
                    setCopyingSms('survey')
                    await navigator.clipboard.writeText(surveySmsText)
                    showToast('Survey SMS copied', 'success')
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Copy failed', 'error')
                  } finally {
                    setCopyingSms(null)
                  }
                }}
              />
            )}
          </div>

          {/* Survey SMS section — V3 SPEC feedback system (NOT Apr 20 P0.4) */}
          {booking?.status === 'completed' && booking?.feedback_link_token && !booking?.feedback_received_at && (
            <div className="mt-6 bg-white border border-zinc-200 rounded-lg p-4">
              <h2 className="text-sm font-semibold mb-3">Survey SMS</h2>

              <pre className="bg-zinc-50 p-3 rounded text-xs whitespace-pre-wrap font-mono mb-3">
                {renderOrderFeedbackSMS({
                  booking_number: booking.booking_number,
                  worker_name: activeAssignment?.worker?.name ?? 'အကူ',
                  token: booking.feedback_link_token,
                })}
              </pre>

              {booking.feedback_link_sent_at ? (
                <div className="text-xs text-green-600">
                  ✓ Sent {new Date(booking.feedback_link_sent_at).toLocaleString()}
                </div>
              ) : (
                <button
                  onClick={async () => {
                    const text = renderOrderFeedbackSMS({
                      booking_number: booking.booking_number,
                      worker_name: activeAssignment?.worker?.name ?? 'အကူ',
                      token: booking.feedback_link_token!,
                    })
                    await navigator.clipboard.writeText(text)
                    setShowSurveyModal(true)
                  }}
                  className="px-3 py-2 text-sm border border-zinc-300 rounded hover:bg-zinc-50"
                >
                  Copy Survey SMS
                </button>
              )}
            </div>
          )}

          {/* Customer Feedback display — V3 SPEC */}
          {feedback && (
            <div className="mt-6 bg-white border border-zinc-200 rounded-lg p-4">
              <h2 className="text-sm font-semibold mb-3">Customer Feedback</h2>
              <div className="text-2xl mb-2">
                {'★'.repeat(feedback.rating)}{'☆'.repeat(5 - feedback.rating)}
              </div>
              {feedback.comment && (
                <p className="text-sm text-zinc-700 mt-2">{feedback.comment}</p>
              )}
              <div className="text-xs text-zinc-500 mt-3">
                Source: {feedback.source === 'self_service' ? 'Customer survey' : feedback.source === 'ops_call' ? 'Ops phone call' : feedback.source === 'telegram' ? 'Telegram' : 'Messenger'}
                {' · '}
                {new Date(feedback.submitted_at).toLocaleString()}
              </div>
            </div>
          )}

          {/* Action Card */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5 space-y-3">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Actions
            </h2>

            {/* PENDING → Assign Worker */}
            {(status === 'pending' || (cashOnArrival && status === 'pending_assignment' && !activeAssignment)) && (
              <div className="space-y-2">
                <button
                  onClick={() => !paymentBlocked && setShowWorkerPicker(!showWorkerPicker)}
                  disabled={paymentBlocked}
                  title={paymentBlocked ? 'ငွေမလက်ခံရသေးပါ' : undefined}
                  className={`w-full flex items-center justify-between text-sm px-4 py-2.5 rounded-lg transition-colors ${
                    paymentBlocked
                      ? 'bg-zinc-100 text-zinc-400 cursor-not-allowed'
                      : 'bg-[#29b672] text-white hover:bg-[#34c47e]'
                  }`}
                >
                  Worker ချိတ်မည်
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${showWorkerPicker ? 'rotate-180' : ''}`}
                  />
                </button>
                {showWorkerPicker && (
                  <div className="border border-zinc-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    {workers.length === 0 ? (
                      <p className="text-xs text-zinc-400 p-3">No active workers</p>
                    ) : (
                      workers.map((w) => (
                        <button
                          key={w.id}
                          onClick={() => {
                            setShowWorkerPicker(false)
                            runAction('assign', () =>
                              assignWorkerDetailAction(booking.id, w.id)
                            )
                          }}
                          disabled={actionLoading === 'assign'}
                          className="w-full text-left px-3 py-2.5 hover:bg-zinc-50 border-b border-zinc-100 last:border-0 transition-colors disabled:opacity-60"
                        >
                          <div className="text-sm font-medium text-zinc-800">{w.name}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {tierLabel(w.tier)}
                            {w.township && ` · ${w.township}`}
                            {' · '}
                            <span className="capitalize">{w.branch}</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
                {paymentBlocked && (
                  <p className="text-xs text-orange-600 text-center">
                    ငွေကြေးအတည်ပြုမှ Assign ရပါမည်
                  </p>
                )}
                {actionLoading === 'assign' && (
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Loader2 size={12} className="animate-spin" />
                    Assigning...
                  </div>
                )}
              </div>
            )}

            {/* PENDING_ASSIGNMENT → Accept / Reject */}
            {status === 'pending_assignment' && activeAssignment && (
              <div className="space-y-2">
                <p className="text-xs text-zinc-500">
                  Worker:{' '}
                  <span className="font-medium text-zinc-700">
                    {activeAssignment.worker?.name ?? '—'}
                  </span>
                </p>
                <button
                  onClick={() =>
                    runAction('accept', () =>
                      acceptWorkerAssignmentAction(booking.id, activeAssignment.id)
                    )
                  }
                  disabled={!!actionLoading}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60"
                >
                  {actionLoading === 'accept' && <Loader2 size={13} className="animate-spin" />}
                  Worker လက်ခံ
                </button>
                <button
                  onClick={() =>
                    runAction('reject', () =>
                      rejectWorkerAssignmentAction(booking.id, activeAssignment.id)
                    )
                  }
                  disabled={!!actionLoading}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50 transition-colors disabled:opacity-60"
                >
                  {actionLoading === 'reject' && <Loader2 size={13} className="animate-spin" />}
                  Worker ငြင်း
                </button>
              </div>
            )}

            {!!activeAssignment?.worker?.id && (
              <button
                onClick={() => setShowComplaintModal(true)}
                className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-white border border-red-200 text-red-700 rounded-lg hover:bg-red-50 transition-colors"
              >
                Complaint တင်မည်
              </button>
            )}

            {/* ASSIGNED → Start Job */}
            {status === 'assigned' && (
              <div className="space-y-2">
                <button
                  onClick={() =>
                    runAction('arrived', async () => {
                      const res = await markWorkerArrivedAction(booking.id)
                      if (res?.isLate) {
                        showToast('30 min+ နောက်ကျ — Fine 2,000 ks', 'info')
                      } else {
                        showToast('Worker ရောက်ပြီ', 'success')
                      }
                    })
                  }
                  disabled={!!actionLoading}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                >
                  {actionLoading === 'arrived' && <Loader2 size={13} className="animate-spin" />}
                  Worker ရောက်ပြီ
                </button>
                <button
                  onClick={() => setShowNoShowConfirm(true)}
                  disabled={!!actionLoading}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-60"
                >
                  Worker မလာ
                </button>
                <button
                  onClick={() =>
                    runAction('start', () => startJobAction(booking.id))
                  }
                  disabled={!!actionLoading}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-60"
                >
                  {actionLoading === 'start' && <Loader2 size={13} className="animate-spin" />}
                  အလုပ်စတင်
                </button>
              </div>
            )}

            {/* IN_PROGRESS → Complete */}
            {status === 'in_progress' && (
              <div>
                {!smsComplete && booking?.status !== 'completed' && booking?.status !== 'cancelled' && (
                  <div className="mb-3 px-4 py-3 rounded border-l-[3px] border-l-[#A32D2D] bg-[#FEF2F2] text-sm">
                    <div className="font-medium text-[#A32D2D] mb-1">Complete မလုပ်နိုင်ပါ</div>
                    <div className="text-gray-700">
                      {!booking?.worker_sms_sent && <div>• Worker SMS မပို့ရသေးပါ</div>}
                      {!booking?.customer_sms_sent && <div>• Customer SMS မပို့ရသေးပါ</div>}
                    </div>
                  </div>
                )}
                <button
                  onClick={() => void handleCompleteWithRating()}
                  disabled={!!actionLoading || !canComplete}
                  className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {actionLoading === 'complete' && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  အလုပ်ပြီးဆုံး
                </button>
              </div>
            )}

            {/* Terminal states */}
            {status === 'completed' && (
              <div className="text-center py-1 space-y-1">
                <p className="text-sm text-green-600 font-medium">
                  Booking ပြီးဆုံးပါပြီ
                </p>
                {booking.payment_status === 'confirmed' ? (
                  <p className="text-xs text-emerald-500">ငွေလက်ခံပြီး ✓</p>
                ) : (
                  <p className="text-xs text-orange-500">ငွေပေးချေမှု အတည်ပြုရန် ကျန်ပါသေးသည်</p>
                )}
              </div>
            )}
            {status === 'cancelled' && (
              <div className="text-center py-1">
                <p className="text-sm text-red-600 font-medium">Booking ပယ်ဖျက်ထားပါသည်</p>
                {(booking.cancellation_fee ?? 0) > 0 && (
                  <p className="text-xs text-zinc-400 mt-1">
                    Fee: {formatMMK(booking.cancellation_fee)}
                  </p>
                )}
              </div>
            )}

            {/* Cancel */}
            {canCancel && (
              <div className="pt-2 border-t border-zinc-100">
                <button
                  onClick={() => setShowCancelConfirm(true)}
                  className="w-full text-sm text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg transition-colors"
                >
                  Booking ပယ်ဖျက်
                </button>
              </div>
            )}
          </div>

          {/* Worker Info Card */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5">
            <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">
              Worker
            </h2>
            {activeAssignment?.worker ? (
              <div>
                <p className="text-sm font-medium text-zinc-800">
                  {activeAssignment.worker.name}
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  {tierLabel(activeAssignment.worker.tier)}
                  {activeAssignment.worker.township &&
                    ` · ${activeAssignment.worker.township}`}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5 capitalize">
                  {activeAssignment.assignment_status}
                </p>
              </div>
            ) : (
              <p className="text-sm text-zinc-400 italic">Unassigned</p>
            )}
          </div>
        </div>
      </div>

      {/* Cancel Confirm Dialog */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => setShowCancelConfirm(false)}
          />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm mx-4 w-full space-y-4">
            <h3 className="text-sm font-semibold text-zinc-800">
              Booking ပယ်ဖျက်မည်
            </h3>

            {/* Prepaid: show advance/urgent choice */}
            {booking.package_id ? (
              <div className="space-y-2">
                <p className="text-xs text-zinc-500">Prepaid booking — cancel type ရွေးပါ:</p>
                <label className="flex items-start gap-2.5 cursor-pointer group">
                  <input
                    type="radio"
                    name="cancelType"
                    value="advance"
                    checked={cancelTypeChoice === 'advance'}
                    onChange={() => setCancelTypeChoice('advance')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="text-sm font-medium text-zinc-700">Advance cancel</p>
                    <p className="text-xs text-zinc-400">ကြိုပြော — Fee မရှိ (session ပြန်ရ)</p>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer group">
                  <input
                    type="radio"
                    name="cancelType"
                    value="urgent"
                    checked={cancelTypeChoice === 'urgent'}
                    onChange={() => setCancelTypeChoice('urgent')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="text-sm font-medium text-zinc-700">Urgent cancel (ရက်ချင်းတူ)</p>
                    <p className="text-xs text-zinc-400">
                      Fee: {booking.service?.tier === 'vip' ? '22,000' : '15,000'} ကျပ်
                    </p>
                  </div>
                </label>
              </div>
            ) : (
              <>
                <p className="text-sm text-zinc-600">
                  ဒီ Booking ကို ပယ်ဖျက်မှာ သေချာပါသလား?
                </p>
                <p className="text-xs text-zinc-400">
                  Same-day cancellation fee ကျသင့်နိုင်သည်
                </p>
              </>
            )}

            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="text-sm px-4 py-2 bg-white border border-zinc-300 text-zinc-700 rounded-lg hover:bg-zinc-50"
              >
                မဖျက်တော့
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCancelConfirm(false)
                  const ct = booking.package_id ? cancelTypeChoice : undefined
                  handleCancelBooking(ct)
                }}
                disabled={actionLoading === 'cancel'}
                className="text-sm px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 flex items-center gap-2"
              >
                {actionLoading === 'cancel' && (
                  <Loader2 size={13} className="animate-spin" />
                )}
                ပယ်ဖျက်မည်
              </button>
            </div>
          </div>
        </div>
      )}
      <CompleteRatingModal
        open={showRatingModal}
        scheduledHours={scheduledHours}
        loading={ratingLoading}
        onClose={() => !ratingLoading && setShowRatingModal(false)}
        onSubmit={submitRating}
      />
      {showNoShowConfirm && (
        <ConfirmDialog
          title="Worker မလာ"
          message="No-show မှတ်တမ်းတင်မှာ သေချာလား?"
          confirmLabel="အတည်ပြုမည်"
          variant="danger"
          onCancel={() => setShowNoShowConfirm(false)}
          onConfirm={() => {
            setShowNoShowConfirm(false)
            runAction('no_show', async () => {
              const res = await markWorkerNoShowAction(booking.id)
              if (res?.terminated) {
                showToast('No-show 2 ကြိမ် — Worker terminate', 'error')
              } else {
                showToast('⚠️ No-show Fine 10,000 ks', 'info')
              }
            })
          }}
        />
      )}
      <ComplaintModal
        open={showComplaintModal}
        recentBookings={[
          {
            id: booking.id,
            booking_number: booking.booking_number,
            service_date: booking.service_date,
          },
        ]}
        initialBookingId={booking.id}
        onClose={() => setShowComplaintModal(false)}
        onSubmit={async (payload) => {
          if (!activeAssignment?.worker?.id) return
          await submitComplaintAction({
            worker_id: activeAssignment.worker.id,
            booking_id: payload.booking_id,
            level: payload.level,
            description: payload.description,
          })
          if (payload.level === 1) showToast('Fine 2,000 ks ဖြတ်ပြီးပါပြီ', 'info')
          if (payload.level === 2) showToast('Fine 5,000 ks + Investigation', 'info')
          if (payload.level === 3) showToast('Worker suspend လုပ်ပြီးပါပြီ', 'error')
          setShowComplaintModal(false)
        }}
      />
      <SmsConfirmModal
        isOpen={smsModalType !== null}
        smsType={smsModalType ?? 'customer'}
        onConfirmSent={async () => {
          if (smsModalType === 'worker') {
            const result = await markWorkerSmsSentAction(id)
            if (!result.success) throw new Error(result.error ?? 'Worker SMS sent status update failed')
          }
          if (smsModalType === 'customer') {
            const result = await markCustomerSmsSentAction(id)
            if (!result.success) throw new Error(result.error ?? 'Customer SMS sent status update failed')
          }
          await loadData()
          setSmsModalType(null)
          showToast('SMS sent recorded', 'success')
        }}
        onClose={() => setSmsModalType(null)}
      />
      <SmsConfirmModal
        isOpen={showSurveyModal}
        smsType="customer"
        onConfirmSent={async () => {
          await markSurveySmsSentAction(id)
          await loadData()
          setShowSurveyModal(false)
          showToast('Survey SMS sent', 'success')
        }}
        onClose={() => setShowSurveyModal(false)}
      />
    </div>
  )
}
