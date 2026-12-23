'use client'

/**
 * NewBookingForm — 3-step booking wizard for the admin dashboard modal.
 *
 * Step 1: Customer အချက်အလက် (phone lookup → name/address/contact)
 * Step 2: ဝန်ဆောင်မှု ရွေးချယ်ပါ (date/shift → service → options/addons)
 * Step 3: အတည်ပြု (API price breakdown → confirm → create booking)
 *
 * Bug fixes applied:
 *   Bug 1 — All services always rendered (no shift-based filter)
 *   Bug 2 — Strikethrough only when weekend_price ≠ base_price AND date is weekend/holiday
 *   Bug 3 — booking_date trimmed before passing to price-preview API
 *   Bug 4 — No technical terms (API, server, fetch) in visible UI text
 */

import { useState, useEffect, useCallback, useTransition, useRef, useMemo } from 'react'
import { Check, ChevronLeft, ChevronRight, Loader2, UserCheck } from 'lucide-react'
import type { Service, Addon } from '@/types/database'
import {
  createAdminBookingAction,
  getServicesAction,
  getAddonsAction,
  createCustomerAddress,
  getCustomerWithPackagesAction,
} from '../actions'
import { sanitizePhone } from '@/lib/phone-utils'
import { TOWNSHIPS } from '@/lib/townships'
import { offsetDate } from '@/lib/admin-formatters'

const getMyanmarNow = () => {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Yangon' }))
}

const formatDateStr = (d: Date) => {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const getMinBookingDate = () => {
  const mm = getMyanmarNow()
  if (mm.getHours() >= 13) {
    mm.setDate(mm.getDate() + 1)
  }
  return formatDateStr(mm)
}

// ── Pure helpers ──────────────────────────────────────────────────────────────

function getTomorrow(): string {
  return offsetDate(new Date().toISOString().split('T')[0], 1)
}

/** getDay(): 0=Sun … 6=Sat — matches Myanmar weekday list starting Sunday */
const MYANMAR_WEEKDAYS = [
  'တနင်္ဂနွေ',
  'တနင်္လာ',
  'အင်္ဂါ',
  'ဗုဒ္ဓဟူး',
  'ကြာသပတေး',
  'သောကြာ',
  'စနေ',
] as const

function myanmarWeekdayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`)
  return MYANMAR_WEEKDAYS[d.getDay()] ?? ''
}

function getToday(): string {
  return new Date().toISOString().split('T')[0]
}

/** Returns true if dateStr (YYYY-MM-DD) falls on Saturday or Sunday. */
function isWeekendDate(dateStr: string): boolean {
  const d = new Date(dateStr + 'T00:00:00')
  return d.getDay() === 0 || d.getDay() === 6
}


const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)
const fmtMMK = (n: number) => `${fmt(n)} ကျပ်`

function useDebounce<T>(value: T, delay: number): T {
  const [d, setD] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setD(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return d
}

/**
 * When to run customer lookup after sanitizePhone (same rules as /admin/new-booking).
 * 09… length 8–11; 9… without leading 0 length 8–10 (tel / DB variants).
 */
function shouldTriggerCustomerLookup(digits: string): boolean {
  if (!digits) return false
  if (digits.startsWith('09')) {
    return digits.length >= 8 && digits.length <= 11
  }
  if (digits.startsWith('9')) {
    return digits.length >= 8 && digits.length <= 10
  }
  return false
}

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  onClose: () => void
  onSuccess: () => void
  initialCustomerId?: string
  initialPackageId?: string
  onBookingCreated?: () => void
}

interface FormData {
  // ── Step 1: Customer ──
  phone: string
  customerName: string
  customerId: string | null
  branch: 'yangon' | 'mandalay'
  township: string
  streetAddress: string
  nearestBusStop: string
  landmark: string
  isThirdPartyBooking: boolean
  contactName: string
  contactPhone: string
  specialNotes: string
  // ── Step 2: Service ──
  date: string
  shift: 'morning' | 'noon'
  serviceId: string
  workerCount: 1 | 2 | 3 | 4   // supports 1-4 workers
  gender: 'female' | 'male'           // single-worker preference
  femaleCount: number                 // multi-worker: female count (0–workerCount); male = workerCount - femaleCount
  selectedAddonIds: string[]
  paymentChannel: string
  paymentRef: string
}

interface FoundCustomer {
  id: string
  name: string
  phone: string
  township: string | null
  address: string | null
  branch: string | null
  booking_count: number
}

/** Active package row from customer-lookup API */
interface LookupPackage {
  id: string
  package_name: string
  service_id: string
  remaining_sessions: number
  total_sessions: number
  expiry_date: string
  status: string
}

interface PriceBreakdown {
  service_fee: number
  second_worker_fee: number
  addon_fees: number
  holiday_fee: number
  urgent_fee: number
  total: number
  day_type: 'weekday' | 'weekend' | 'holiday'
  fee_label: string   // Myanmar label: 'ရုံးပိတ်ရက် အပိုကြေး' | 'စနေ/တနင်္ဂနွေ အပိုကြေး' | ''
}

interface DateInfo {
  is_weekend: boolean
  is_holiday: boolean
  is_same_day: boolean
  holiday_name?: string
}

interface CustomerAddress {
  id: string
  customer_id: string
  label: string
  address: string
  township: string | null
  is_default: boolean
  contact_name: string | null
  contact_phone: string | null
  created_at: string
}

// ── Shared styles ──────────────────────────────────────────────────────────────

const inputCls =
  'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white ' +
  'focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 ' +
  'placeholder:text-gray-400 text-gray-900'

const selectCls =
  'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white ' +
  'focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 ' +
  'text-gray-900 cursor-pointer'

const PAYMENT_CHANNELS = ['KBZPay', 'WavePay', 'CB Pay', 'Cash', 'Bank Transfer'] as const

// ── Step indicator (3 steps) ──────────────────────────────────────────────────

const STEP_LABELS = ['အချက်အလက်', 'ဝန်ဆောင်မှု', 'အတည်ပြု']

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center px-6 py-3 border-b border-gray-100 bg-gray-50">
      {STEP_LABELS.map((label, i) => {
        const step = i + 1
        const done = step < current
        const active = step === current
        return (
          <div key={step} className="flex items-center flex-1">
            <div className="flex flex-col items-center">
              <div
                className={[
                  'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold',
                  done ? 'bg-green-500 text-white' : active ? 'bg-blue-600 text-white' : 'bg-zinc-200 text-zinc-500',
                ].join(' ')}
              >
                {done ? <Check className="w-3.5 h-3.5" /> : step}
              </div>
              <span className={[
                'mt-1 text-[10px] font-medium whitespace-nowrap',
                active ? 'text-blue-600' : done ? 'text-green-600' : 'text-zinc-400',
              ].join(' ')}>
                {label}
              </span>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div className={[
                'flex-1 h-0.5 mx-2 mt-[-14px]',
                done ? 'bg-green-400' : 'bg-zinc-200',
              ].join(' ')} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── Section divider ───────────────────────────────────────────────────────────

function SectionDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
        {label}
      </span>
      <div className="flex-1 h-px bg-gray-200" />
    </div>
  )
}

// ── Toggle pair button ────────────────────────────────────────────────────────

function TogglePair<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; subLabel?: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={[
            'px-3 py-2.5 rounded-lg border text-sm font-medium text-left transition-colors',
            value === o.value
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'bg-white border-gray-200 text-gray-700 hover:border-blue-300',
          ].join(' ')}
        >
          <div className="font-semibold">{o.label}</div>
          {o.subLabel && (
            <div className={['text-xs mt-0.5', value === o.value ? 'text-blue-200' : 'text-gray-400'].join(' ')}>
              {o.subLabel}
            </div>
          )}
        </button>
      ))}
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═════════════════════════════════════════════════════════════════════════════

export default function NewBookingForm({
  onClose,
  onSuccess,
  initialCustomerId,
  initialPackageId,
  onBookingCreated,
}: Props) {
  const parseAddressParts = (raw: string | null | undefined) => {
    const parts = (raw ?? '').split('|').map((s) => s.trim()).filter(Boolean)
    const street = parts.find((p) => !p.startsWith('ကားမှတ်တိုင်:') && !p.startsWith('အနီး:')) ?? ''
    const nearestBusStop = parts.find((p) => p.startsWith('ကားမှတ်တိုင်:'))?.replace('ကားမှတ်တိုင်:', '').trim() ?? ''
    const landmark = parts.find((p) => p.startsWith('အနီး:'))?.replace('အနီး:', '').trim() ?? ''
    return { street, nearestBusStop, landmark }
  }

  const composeAddress = (street: string, nearestBusStop: string, landmark: string) =>
    [street.trim(), nearestBusStop.trim() ? `ကားမှတ်တိုင်: ${nearestBusStop.trim()}` : '', landmark.trim() ? `အနီး: ${landmark.trim()}` : '']
      .filter(Boolean)
      .join(' | ')

  const isPast1PM = getMyanmarNow().getHours() >= 13

  // ── Catalog data ──
  const [currentStep, setCurrentStep] = useState(1)
  const [services, setServices] = useState<Service[]>([])
  const [addons, setAddons] = useState<Addon[]>([])
  const [dataLoading, setDataLoading] = useState(true)

  // ── Form state (persists across all steps) ──
  const [formData, setFormData] = useState<FormData>({
    phone: '',
    customerName: '',
    customerId: null,
    branch: 'yangon',
    township: '',
    streetAddress: '',
    nearestBusStop: '',
    landmark: '',
    isThirdPartyBooking: false,
    contactName: '',
    contactPhone: '',
    specialNotes: '',
    date: getMinBookingDate(),
    shift: 'morning',
    serviceId: '',
    workerCount: 1,
    gender: 'female',
    femaleCount: 1,
    selectedAddonIds: [],
    paymentChannel: '',
    paymentRef: '',
  })

  // ── Customer lookup ──
  const [foundCustomer, setFoundCustomer] = useState<FoundCustomer | null>(null)
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupDone, setLookupDone] = useState(false)
  const lookupRequestIdRef = useRef(0)
  const [customerPackages, setCustomerPackages] = useState<LookupPackage[]>([])
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null)

  // ── Saved addresses ──
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null)
  const [addingNewAddress, setAddingNewAddress] = useState(false)
  const [addressLabel, setAddressLabel] = useState('အိမ်')
  const [isDefaultAddress, setIsDefaultAddress] = useState(false)
  const [addressSaving, setAddressSaving] = useState(false)
  const [addressSaveError, setAddressSaveError] = useState<string | null>(null)
  const [addressSaveSuccess, setAddressSaveSuccess] = useState(false)

  // Reset address state when customer is cleared (invalid / incomplete phone)
  useEffect(() => {
    if (!foundCustomer) {
      setSavedAddresses([])
      setSelectedAddressId(null)
      setAddingNewAddress(false)
      setAddressLabel('အိမ်')
      setIsDefaultAddress(false)
      setCustomerPackages([])
      setSelectedPackage(null)
    }
  }, [foundCustomer])

  const lockedPackageServiceId = useMemo(() => {
    if (!selectedPackage) return null
    return customerPackages.find((p) => p.id === selectedPackage)?.service_id ?? null
  }, [selectedPackage, customerPackages])

  const step3PackageSummaryRow = useMemo((): [string, string] | null => {
    if (!selectedPackage) return null
    const pm = customerPackages.find((p) => p.id === selectedPackage)
    if (!pm) return null
    return ['Package', `${pm.package_name} · ကျန် ${pm.remaining_sessions}/${pm.total_sessions} session`]
  }, [selectedPackage, customerPackages])

  // ── Date context (fetched in Step 2) ──
  const [dateInfo, setDateInfo] = useState<DateInfo | null>(null)

  // ── Price breakdown (fetched in Step 3) ──
  const [priceBreakdown, setPriceBreakdown] = useState<PriceBreakdown | null>(null)
  const [priceLoading, setPriceLoading] = useState(false)

  // ── UI state ──
  const [stepError, setStepError] = useState<string | null>(null)
const [isPending, startTransition] = useTransition()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [successBookingNumber, setSuccessBookingNumber] = useState<string | null>(null)
  const [addressSaveWarning, setAddressSaveWarning] = useState<string | null>(null)

  // ── Load services + addons on mount ──────────────────────────────────────────
  useEffect(() => {
    Promise.all([getServicesAction(), getAddonsAction()])
      .then(([svcs, ads]) => {
        setServices(svcs)
        setAddons(ads)
        if (svcs.length > 0) setFormData((p) => ({ ...p, serviceId: svcs[0].id }))
      })
      .finally(() => setDataLoading(false))
  }, [])

  // ── Pre-fill from customer_id + package_id (e.g. from Package Detail page) ──
  useEffect(() => {
    if (!initialCustomerId) return
    getCustomerWithPackagesAction(initialCustomerId).then((data) => {
      if (!data) return
      const { customer: c, packages: pkgs, addresses } = data
      const branchVal: 'yangon' | 'mandalay' = c.branch === 'mandalay' ? 'mandalay' : 'yangon'
      const townList = TOWNSHIPS[branchVal]
      setFoundCustomer({ ...c, booking_count: 0 })
      setCustomerPackages(pkgs as LookupPackage[])
      setSavedAddresses(addresses as CustomerAddress[])
      setLookupDone(true)
      // Select the specific package if provided, else auto-select if only one
      const pkgToSelect = initialPackageId
        ? pkgs.find((p) => p.id === initialPackageId)?.id ?? null
        : pkgs.length === 1 ? pkgs[0].id : null
      setSelectedPackage(pkgToSelect)
      if (addresses.length > 0) {
        const defaultAddr = addresses.find((a) => a.is_default) ?? addresses[0]
          const parsed = parseAddressParts(defaultAddr.address)
        setSelectedAddressId(defaultAddr.id)
        setFormData((prev) => ({
          ...prev,
          phone: c.phone,
          customerName: c.name,
          customerId: c.id,
          branch: branchVal,
          township: defaultAddr.township ?? (townList.includes(c.township ?? '') ? (c.township ?? '') : prev.township),
            streetAddress: parsed.street,
            nearestBusStop: parsed.nearestBusStop,
            landmark: parsed.landmark,
          serviceId: pkgToSelect ? pkgs.find((p) => p.id === pkgToSelect)?.service_id ?? prev.serviceId : prev.serviceId,
        }))
      } else {
          const parsed = parseAddressParts(c.address)
        setFormData((prev) => ({
          ...prev,
          phone: c.phone,
          customerName: c.name,
          customerId: c.id,
          branch: branchVal,
          township: townList.includes(c.township ?? '') ? (c.township ?? '') : prev.township,
            streetAddress: parsed.street || prev.streetAddress,
            nearestBusStop: parsed.nearestBusStop,
            landmark: parsed.landmark,
          serviceId: pkgToSelect ? pkgs.find((p) => p.id === pkgToSelect)?.service_id ?? prev.serviceId : prev.serviceId,
        }))
      }
    }).catch(() => {/* silently ignore — user can search manually */})
  }, [initialCustomerId, initialPackageId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Date-context fetch (debounced; runs when date changes in Step 2) ─────────
  // Uses any loaded service as a proxy — result only depends on the date.
  const debouncedDate = useDebounce(formData.date, 400)
  const debouncedPhone = useDebounce(formData.phone, 500)

  useEffect(() => {
    if (!debouncedDate || services.length === 0) { setDateInfo(null); return }
    const proxyId = formData.serviceId || services[0].id
    fetch('/api/admin/price-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: proxyId,
        booking_date: debouncedDate.trim(), // Bug 3: trim before send
        worker_count: 1,
        addon_ids: [],
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!d.error) {
          setDateInfo({
            is_weekend: d.is_weekend ?? false,
            is_holiday: d.is_holiday ?? false,
            is_same_day: d.is_same_day ?? false,
            holiday_name: d.holiday_name,
          })
        }
      })
      .catch(() => setDateInfo(null))
  }, [debouncedDate, services]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Full price breakdown (called on entering Step 3) ─────────────────────────
  const fetchPriceBreakdown = useCallback(async () => {
    if (!formData.serviceId || !formData.date) return
    setPriceLoading(true)
    setPriceBreakdown(null)
    try {
      const res = await fetch('/api/admin/price-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: formData.serviceId,
          booking_date: formData.date.trim(), // Bug 3: trim
          worker_count: formData.workerCount,
          addon_ids: formData.selectedAddonIds,
        }),
      })
      const d = await res.json()
      if (d?.breakdown) setPriceBreakdown(d.breakdown)
    } catch {
      // shown via "ထပ်ကြိုးစားပါ" retry button in Step 3
    } finally {
      setPriceLoading(false)
    }
  }, [formData.serviceId, formData.date, formData.workerCount, formData.selectedAddonIds])

  const packageBookingActive = selectedPackage !== null

  useEffect(() => {
    if (currentStep !== 3) return
    if (packageBookingActive) {
      const addonsFee = addons
        .filter((a) => formData.selectedAddonIds.includes(a.id))
        .reduce((sum, a) => sum + a.price, 0)
      setPriceLoading(false)
      setPriceBreakdown({
        service_fee: 0,
        second_worker_fee: 0,
        addon_fees: addonsFee,
        holiday_fee: 0,
        urgent_fee: 0,
        total: addonsFee,
        day_type: dateInfo?.is_holiday ? 'holiday' : dateInfo?.is_weekend ? 'weekend' : 'weekday',
        fee_label: '',
      })
      return
    }
    fetchPriceBreakdown()
  }, [currentStep, packageBookingActive, fetchPriceBreakdown, dateInfo?.is_holiday, dateInfo?.is_weekend, addons, formData.selectedAddonIds])

  // ── Customer phone lookup ─────────────────────────────────────────────────────
  const lookupCustomer = useCallback(async (p: string) => {
    const cleaned = sanitizePhone(p)
    if (!shouldTriggerCustomerLookup(cleaned)) return
    const requestId = ++lookupRequestIdRef.current
    setLookingUp(true)
    setLookupDone(false)
    setFoundCustomer(null)
    try {
      const res = await fetch(`/api/admin/customer-lookup?phone=${encodeURIComponent(cleaned)}`, {
        cache: 'no-store',
      })
      const d = await res.json()
      if (requestId !== lookupRequestIdRef.current) return
      if (d.customer) {
        const c = d.customer
        const branchVal: 'yangon' | 'mandalay' = c.branch === 'mandalay' ? 'mandalay' : 'yangon'
        const townList = TOWNSHIPS[branchVal]
        const pkgs: LookupPackage[] = Array.isArray(d.packages) ? d.packages : []
        setCustomerPackages(pkgs)
        if (pkgs.length === 1) {
          setSelectedPackage(pkgs[0].id)
        } else {
          setSelectedPackage(null)
        }
        // Backward/forward compat: some environments may return `saved_addresses`.
        const addrsRaw = (d.addresses ?? d.saved_addresses) as unknown
        const addrs: CustomerAddress[] = Array.isArray(addrsRaw) ? addrsRaw : []
        setSavedAddresses(addrs)
        setAddingNewAddress(false)
        setFoundCustomer({ ...c, booking_count: d.booking_count ?? 0 })

        if (addrs.length > 0) {
          const defaultAddr = addrs.find((a) => a.is_default) ?? addrs[0]
          const parsed = parseAddressParts(defaultAddr.address)
          setSelectedAddressId(defaultAddr.id)
          setFormData((prev) => ({
            ...prev,
            customerName: c.name ?? prev.customerName,
            customerId: c.id,
            branch: branchVal,
            township: defaultAddr.township ?? (townList.includes(c.township ?? '') ? (c.township ?? '') : prev.township),
            streetAddress: parsed.street,
            nearestBusStop: parsed.nearestBusStop,
            landmark: parsed.landmark,
            serviceId: pkgs.length === 1 ? pkgs[0].service_id : prev.serviceId,
            selectedAddonIds: pkgs.length === 1 ? [] : prev.selectedAddonIds,
          }))
        } else {
          const parsed = parseAddressParts(c.address)
          setSelectedAddressId(null)
          setFormData((prev) => ({
            ...prev,
            customerName: c.name ?? prev.customerName,
            customerId: c.id,
            branch: branchVal,
            township: townList.includes(c.township ?? '') ? (c.township ?? '') : prev.township,
            streetAddress: parsed.street || prev.streetAddress,
            nearestBusStop: parsed.nearestBusStop,
            landmark: parsed.landmark,
            serviceId: pkgs.length === 1 ? pkgs[0].service_id : prev.serviceId,
            selectedAddonIds: pkgs.length === 1 ? [] : prev.selectedAddonIds,
          }))
        }
      } else {
        setSavedAddresses([])
        setCustomerPackages([])
        setSelectedPackage(null)
      }
    } catch {
      // new customer — silently continue
    } finally {
      if (requestId !== lookupRequestIdRef.current) return
      setLookingUp(false)
      setLookupDone(true)
    }
  }, [])

  // ── Auto lookup: debounced phone; debounced value must match live input (same as new-booking)
  useEffect(() => {
    const live = sanitizePhone(formData.phone)
    if (live.length === 0) {
      setLookupDone(false)
      setFoundCustomer(null)
      setFormData((prev) => ({ ...prev, customerId: null, customerName: '' }))
      return
    }
    const d = sanitizePhone(debouncedPhone)
    if (d !== live) return
    if (!shouldTriggerCustomerLookup(d)) {
      setLookupDone(false)
      setFoundCustomer(null)
      setFormData((prev) => ({ ...prev, customerId: null }))
      return
    }
    lookupCustomer(debouncedPhone)
  }, [debouncedPhone, formData.phone, lookupCustomer])

  // ── Helpers ───────────────────────────────────────────────────────────────────

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setFormData((p) => ({ ...p, [key]: value }))
  }

  function applyPackagePick(pkg: LookupPackage | null) {
    if (pkg === null) {
      setSelectedPackage(null)
      return
    }
    setSelectedPackage(pkg.id)
    setFormData((prev) => ({
      ...prev,
      serviceId: pkg.service_id,
      selectedAddonIds: [],
    }))
  }

  function toggleAddon(id: string) {
    setFormData((p) => ({
      ...p,
      selectedAddonIds: p.selectedAddonIds.includes(id)
        ? p.selectedAddonIds.filter((x) => x !== id)
        : [...p.selectedAddonIds, id],
    }))
  }

  /** Bug 2 fix: only apply weekend_price when it differs from base_price. */
  function getDisplayPrice(svc: Service): number {
    if (
      dateInfo &&
      (dateInfo.is_weekend || dateInfo.is_holiday) &&
      svc.weekend_price !== null &&
      svc.weekend_price !== svc.base_price
    ) {
      return svc.weekend_price
    }
    return svc.base_price
  }

  /** Bug 2 fix: only show strikethrough when prices differ and date is weekend/holiday. */
  function showStrikethrough(svc: Service): boolean {
    if (!dateInfo) return false
    if (svc.weekend_price === null || svc.weekend_price === svc.base_price) return false
    return dateInfo.is_weekend || dateInfo.is_holiday
  }

  const selectedSvc = services.find((s) => s.id === formData.serviceId) ?? null
  const is8hr = (selectedSvc?.duration_hours ?? 0) >= 8

  // Shift display string (CLAUDE.md §1 exact times)
  const shiftLabel = is8hr
    ? '9:00 AM – 5:00 PM (တစ်နေ့တာ)'
    : formData.shift === 'morning'
      ? '9:00 AM – 12:00 PM (မနက်ဆိုင်း)'
      : '2:00 PM – 5:00 PM (နေ့ဆိုင်း)'

  // Client-side addons total
  const addonsTotal = addons
    .filter((a) => formData.selectedAddonIds.includes(a.id))
    .reduce((sum, a) => sum + a.price, 0)

  // Client-side estimated subtotal for Step 2
  const svcPrice = selectedSvc ? getDisplayPrice(selectedSvc) : 0
  // Weekend / holiday fee: +10,000 — must be included in subtotal to match API total
  const weekendHolidayFee = (dateInfo?.is_weekend || dateInfo?.is_holiday) ? 10_000 : 0
  const clientSubtotal =
    svcPrice +
    (formData.workerCount > 1 ? Math.round(svcPrice * 0.8) * (formData.workerCount - 1) : 0) +
    addonsTotal +
    weekendHolidayFee

  const selectedAddonNames = addons
    .filter((a) => formData.selectedAddonIds.includes(a.id))
    .map((a) => a.name)

  // ── Step navigation ───────────────────────────────────────────────────────────

  function handleNext() {
    setStepError(null)
    if (currentStep === 1) {
      if (!shouldTriggerCustomerLookup(sanitizePhone(formData.phone))) {
        setStepError('ဖုန်း 09 ဖြင့် ဂဏန်း ၉ လုံးမှ ၁၁ လုံးအတွင်း ဖြည့်ပေးပါ')
        return
      }
      if (!formData.customerName.trim()) { setStepError('အမည် ဖြည့်ပေးပါ'); return }
      if (!formData.streetAddress.trim()) { setStepError('လိပ်စာ ဖြည့်ပေးပါ'); return }
      if (!formData.township) { setStepError('မြို့နယ် ရွေးပေးပါ'); return }
      if (formData.isThirdPartyBooking && !formData.contactName.trim()) {
        setStepError('ကိုယ်စားလူ အမည် ဖြည့်ပေးပါ'); return
      }
      setCurrentStep(2)
    } else if (currentStep === 2) {
      if (!formData.date) { setStepError('ရက်ရွေးပေးပါ'); return }
      if (!formData.serviceId) { setStepError('ဝန်ဆောင်မှု ရွေးပေးပါ'); return }
      if (!formData.paymentChannel) { setStepError('ငွေပေးချေနည်း ရွေးပေးပါ'); return }
      setCurrentStep(3)
    }
  }

  function handleBack() {
    setStepError(null)
    setCurrentStep((p) => Math.max(1, p - 1))
  }

  // ── Build special_notes string ────────────────────────────────────────────────
  // contact_name/contact_phone have no DB columns → prepend to special_notes.
  function buildSpecialNotes(): string {
    const parts: string[] = []
    if (formData.isThirdPartyBooking && formData.contactName.trim()) {
      const contactLine = [
        'ကိုယ်စား:',
        formData.contactName.trim(),
        formData.contactPhone.trim(),
      ].filter(Boolean).join(' ')
      parts.push(contactLine)
    }
    // Gender breakdown
    if (formData.workerCount === 1) {
      parts.push(`[အကူ: ${formData.gender === 'female' ? 'Female (မ)' : 'Male (ကျား)'}]`)
    } else {
      const maleCount = formData.workerCount - formData.femaleCount
      parts.push(`[အကူ: မ ${formData.femaleCount}, ကျား ${maleCount}]`)
    }
    if (formData.specialNotes.trim()) parts.push(formData.specialNotes.trim())
    return parts.join('\n')
  }

  // ── Submit ────────────────────────────────────────────────────────────────────
  function handleConfirm() {
    const usingPackage = selectedPackage !== null
    if (!usingPackage && !priceBreakdown) {
      setSubmitError('စျေးနှုန်း တွက်ချက်ပြီးရန် ခဏစောင့်ပေးပါ')
      return
    }
    setSubmitError(null)
    const now = getMyanmarNow()
    const todayStr = formatDateStr(now)
    const selectedDate = formData?.date || ''
    if (selectedDate === todayStr && now.getHours() >= 13) {
      alert('1PM ကျော်ပြီးဖြစ်တဲ့အတွက် ဒီနေ့ order တင်လို့ မရပါ')
      return
    }
    const effectiveShift: 'morning' | 'noon' = is8hr ? 'morning' : formData.shift
    const fd = new FormData()
    fd.set('phone', sanitizePhone(formData.phone))
    fd.set('customerName', formData.customerName.trim() || 'Admin Customer')
    fd.set('serviceId', formData.serviceId)
    fd.set('date', formData.date.trim())
    fd.set('shift', effectiveShift)
    fd.set('teamSize', String(formData.workerCount))
    fd.set('township', formData.township)
    fd.set('address', composeAddress(formData.streetAddress, formData.nearestBusStop, formData.landmark))
    fd.set('branch', formData.branch)
    fd.set('discount', '0')
    fd.set('packageId', selectedPackage ?? 'none')
    fd.set('sessionLabel', 'none')
    fd.set('specialNotes', buildSpecialNotes())
    fd.set('paymentChannel', formData.paymentChannel)
    fd.set('paymentRef', formData.paymentRef.trim())

    if (usingPackage) {
      fd.set('totalPrice', String(addonsTotal))
      fd.set('basePrice', '0')
      fd.set('urgentFee', '0')
      fd.set('holidayFee', '0')
      fd.set('addonsTotal', String(addonsTotal))
    } else {
      fd.set('addonsTotal', String(addonsTotal))
      fd.set('totalPrice', String(priceBreakdown!.total))
      fd.set('basePrice', String(priceBreakdown!.service_fee + priceBreakdown!.second_worker_fee))
      fd.set('urgentFee', String(priceBreakdown!.urgent_fee))
      fd.set('holidayFee', String(priceBreakdown!.holiday_fee))
    }

    startTransition(async () => {
      try {
        const result = await createAdminBookingAction(fd)
        setSuccessBookingNumber(result.bookingNumber)
        onBookingCreated?.()
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Booking မဖန်တီးနိုင်ပါ')
      }
    })
  }

  // ── Save address (separate from booking submit) ───────────────────────────────
  async function handleSaveAddress() {
    if (!formData.township) { setAddressSaveError('မြို့နယ် ရွေးပေးပါ'); return }
    if (!formData.streetAddress.trim()) { setAddressSaveError('လိပ်စာ ဖြည့်ပေးပါ'); return }
    if (!formData.customerId) { setAddressSaveError('Customer မရှိပါ'); return }
    setAddressSaveError(null)
    setAddressSaving(true)
    try {
      const newAddr = await createCustomerAddress({
        customer_id: formData.customerId,
        label: addressLabel.trim() || 'အိမ်',
          address: composeAddress(formData.streetAddress, formData.nearestBusStop, formData.landmark),
        township: formData.township,
        is_default: isDefaultAddress,
      })
      if (newAddr.is_default) {
        setSavedAddresses(prev => prev.map(a => ({ ...a, is_default: false })).concat([newAddr]))
      } else {
        setSavedAddresses(prev => [...prev, newAddr])
      }
      setSelectedAddressId(newAddr.id)
      setAddressSaveSuccess(true)
      setTimeout(() => setAddressSaveSuccess(false), 1500)
      setAddingNewAddress(false)
      setAddressLabel('အိမ်')
      setIsDefaultAddress(false)
    } catch (err) {
      setAddressSaveError(err instanceof Error ? err.message : 'လိပ်စာ သိမ်းခြင်း မအောင်မြင်ပါ')
    } finally {
      setAddressSaving(false)
    }
  }

  // ── Reset form ────────────────────────────────────────────────────────────────
  function resetForm() {
    setSuccessBookingNumber(null)
    setCurrentStep(1)
    setFormData({
      phone: '', customerName: '', customerId: null, branch: 'yangon', township: '',
      streetAddress: '', nearestBusStop: '', landmark: '', isThirdPartyBooking: false, contactName: '', contactPhone: '',
      specialNotes: '', date: getMinBookingDate(), shift: 'morning',
      serviceId: services.length > 0 ? services[0].id : '',
      workerCount: 1, gender: 'female', femaleCount: 1, selectedAddonIds: [],
      paymentChannel: '', paymentRef: '',
    })
    setFoundCustomer(null)
    setLookupDone(false)
    setSavedAddresses([])
    setSelectedAddressId(null)
    setAddingNewAddress(false)
    setAddressLabel('အိမ်')
    setIsDefaultAddress(false)
    setAddressSaving(false)
    setAddressSaveSuccess(false)
    setAddressSaveError(null)
    setPriceBreakdown(null)
    setDateInfo(null)
    setStepError(null)
    setSubmitError(null)
    setAddressSaveWarning(null)
    setCustomerPackages([])
    setSelectedPackage(null)
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // SUCCESS SCREEN
  // ═══════════════════════════════════════════════════════════════════════════════

  if (successBookingNumber) {
    return (
      <div className="p-10 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto">
          <Check className="w-8 h-8 text-green-600" />
        </div>
        <h2 className="text-lg font-semibold text-gray-900">Booking ဖန်တီးပြီးပါပြီ</h2>
        {addressSaveWarning && (
          <div className="mx-auto max-w-sm px-4 py-3 bg-amber-50 border border-amber-300 rounded-lg text-sm text-amber-800">
            ⚠ လိပ်စာ သိမ်းခြင်း မအောင်မြင်ပါ: {addressSaveWarning}
          </div>
        )}
        <div className="inline-block bg-gray-50 border border-gray-200 rounded-lg px-6 py-3">
          <p className="text-xs text-gray-400 mb-1">Booking Number</p>
          <p className="text-xl font-mono font-bold text-gray-900">{successBookingNumber}</p>
        </div>
        <div className="flex gap-3 justify-center pt-2">
          <button
            onClick={resetForm}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Booking အသစ် ထပ်တင်မည်
          </button>
          <button
            onClick={onSuccess}
            className="px-4 py-2 bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors"
          >
            Dashboard သို့
          </button>
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // LOADING SKELETON
  // ═══════════════════════════════════════════════════════════════════════════════

  if (dataLoading) {
    return (
      <div>
        <div className="flex items-center px-6 py-3 border-b border-gray-100 bg-gray-50 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-center flex-1">
              <div className="w-7 h-7 rounded-full bg-gray-200 animate-pulse" />
              <div className="mt-1 w-12 h-2 bg-gray-100 rounded animate-pulse" />
            </div>
          ))}
        </div>
        <div className="p-6 space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════════

  return (
    <div className="flex flex-col">
      <StepIndicator current={currentStep} />

      {/* ── STEP 1: Customer အချက်အလက် ─────────────────────────────────────────── */}
      {currentStep === 1 && (
        <div className="p-6 space-y-5">

          {/* Phone field — auto-searches after 500ms (09… 8–11 digits; မြန်မာဂဏန်း → ASCII) */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              ဖုန်းနံပါတ် <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={11}
              value={formData.phone}
              onChange={(e) => {
                const v = sanitizePhone(e.target.value).slice(0, 11)
                update('phone', v)
                setLookupDone(false)
              }}
              placeholder="09xxxxxxxxx"
              className={inputCls}
            />
            <p className="mt-1 text-xs text-gray-500">
              09 ဖြင့် ဂဏန်း ၉–၁၁ လုံး · မြန်မာဂဏန်းလည်း ပြောင်းပေးပါသည် · ခဏစောင့်ပြီး အလိုအလျောက် ရှာပေးပါသည်
            </p>
            {lookingUp && (
              <p className="mt-1 text-xs text-gray-400 flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                ရှာနေသည်…
              </p>
            )}
          </div>

          {/* Customer found + packages */}
          {lookupDone && foundCustomer && (
            <>
              <div className="flex items-start gap-3 p-3.5 bg-green-50 border-l-4 border-green-500 rounded-lg">
                <UserCheck className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-green-800">Customer ရှိပြီးသား</p>
                    <span className="text-xs text-green-600 font-medium bg-green-100 px-2 py-0.5 rounded-full">
                      Booking {foundCustomer.booking_count} ကြိမ်
                    </span>
                  </div>
                  <p className="text-xs text-green-700 mt-0.5">
                    {foundCustomer.name} · {foundCustomer.phone}
                  </p>
                </div>
              </div>

              {customerPackages.length > 0 && (
                <div className="rounded-lg border border-violet-200 bg-[#EEEDFE] px-3.5 py-3 space-y-2">
                  <p className="text-sm font-semibold text-[#3C3489]">Active Package ရှိပါတယ်</p>
                  <div className="space-y-2">
                    {customerPackages.map((pkg) => (
                      <label
                        key={pkg.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          selectedPackage === pkg.id
                            ? 'border-violet-500 bg-white shadow-sm'
                            : 'border-violet-100 bg-white/60 hover:border-violet-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="booking-package"
                          checked={selectedPackage === pkg.id}
                          onChange={() => applyPackagePick(pkg)}
                          className="mt-0.5 text-violet-600"
                        />
                        <div className="flex-1 min-w-0 text-sm">
                          <span className="font-medium text-[#3C3489]">{pkg.package_name}</span>
                          <span className="text-violet-700/90 text-xs block mt-0.5">
                            ကျန်အကြိမ် {pkg.remaining_sessions} / {pkg.total_sessions}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                  {selectedPackage !== null && (
                    <button
                      type="button"
                      onClick={() => applyPackagePick(null)}
                      className="text-xs text-violet-800 underline hover:text-violet-950"
                    >
                      Package မသုံးပါ — ပုံမှန်ငွေပေးချေ
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {/* Lookup finished, no row — amber (not the old gray “new customer” card) */}
          {lookupDone &&
            !foundCustomer &&
            !lookingUp &&
            sanitizePhone(formData.phone).length > 0 &&
            shouldTriggerCustomerLookup(sanitizePhone(formData.phone)) && (
              <div className="rounded-lg px-3 py-2.5 text-sm bg-amber-50 border border-amber-200 text-amber-900">
                Customer မတွေ့ပါ
              </div>
            )}

          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              အမည် <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={formData.customerName}
              onChange={(e) => update('customerName', e.target.value)}
              placeholder="Customer အမည်"
              className={inputCls}
            />
          </div>

          {/* Branch */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Branch</label>
            <select
              value={formData.branch}
              onChange={(e) => {
                update('branch', e.target.value as 'yangon' | 'mandalay')
                update('township', '')
              }}
              className={selectCls}
            >
              <option value="yangon">Yangon</option>
              <option value="mandalay">Mandalay</option>
            </select>
          </div>

          {/* ===== ADDRESS SECTION START ===== */}
          {foundCustomer && savedAddresses.length > 0 && !addingNewAddress ? (
            // STATE 1: Saved address cards
            <div>
              <p className="text-sm font-medium text-zinc-500 mb-2">သိမ်းထားပြီး လိပ်စာများ</p>
              {savedAddresses.map(addr => (
                <div
                  key={addr.id}
                  onClick={() => {
                    setSelectedAddressId(addr.id)
                    const parsed = parseAddressParts(addr.address)
                    setFormData(prev => ({
                      ...prev,
                      streetAddress: parsed.street,
                      nearestBusStop: parsed.nearestBusStop,
                      landmark: parsed.landmark,
                      township: addr.township ?? prev.township,
                    }))
                  }}
                  className={`border rounded-lg p-3 mb-2 cursor-pointer ${selectedAddressId === addr.id ? 'border-blue-500 bg-blue-50' : 'border-zinc-200 hover:border-zinc-300'}`}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex gap-1 mb-1">
                        <span className="bg-zinc-100 text-zinc-600 text-xs px-2 py-0.5 rounded">{addr.label || 'အိမ်'}</span>
                        {addr.is_default && <span className="bg-green-100 text-green-700 text-xs px-2 py-0.5 rounded">Default</span>}
                      </div>
                      <p className="text-sm">{addr.address}</p>
                      <p className="text-xs text-zinc-500">{addr.township}</p>
                      {addr.contact_name && <p className="text-xs text-zinc-400">ဆက်သွယ်ရန်: {addr.contact_name} {addr.contact_phone}</p>}
                    </div>
                    <span className={`text-xs ${selectedAddressId === addr.id ? 'text-blue-600' : 'text-zinc-400'}`}>
                      {selectedAddressId === addr.id ? 'ရွေးပြီး ✓' : 'ရွေးမည်'}
                    </span>
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => { setAddingNewAddress(true); setFormData(prev => ({ ...prev, streetAddress: '', township: '' })) }} className="text-sm text-blue-600 hover:underline mt-1">
                ＋ လိပ်စာ အသစ်ထည့်မည်
              </button>
            </div>
          ) : (
            // STATE 2 (adding new) or STATE 3 (no saved addresses)
            <div>
              {foundCustomer && savedAddresses.length === 0 && (
                <p className="text-[13px] text-[#854F0B] mb-2">
                  သိမ်းထားသော လိပ်စာ မရှိပါ — အောက်တွင် ထည့်ပါ
                </p>
              )}
              {foundCustomer && savedAddresses.length > 0 && addingNewAddress && (
                <button type="button" onClick={() => {
                  setAddingNewAddress(false)
                  const prev = savedAddresses.find(a => a.id === selectedAddressId) || savedAddresses.find(a => a.is_default) || savedAddresses[0]
                  if (prev) setFormData(p => ({ ...p, streetAddress: prev.address, township: prev.township ?? p.township }))
                }} className="text-sm text-blue-600 hover:underline mb-2">
                  ← သိမ်းထားပြီး လိပ်စာများ ပြန်ကြည့်မည်
                </button>
              )}
              <div className="mb-2">
                <label className="block text-sm text-zinc-600 mb-1">မြို့နယ်</label>
                <select
                  value={formData.township}
                  onChange={e => setFormData(prev => ({ ...prev, township: e.target.value }))}
                  className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  <option value="">-- ရွေးပါ --</option>
                  {TOWNSHIPS[formData.branch].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="mb-2">
                <label className="block text-sm text-zinc-600 mb-1">လိပ်စာ (အိမ်အမှတ်၊ လမ်းအမည်) *</label>
                <textarea
                  value={formData.streetAddress}
                  onChange={e => { setFormData(prev => ({ ...prev, streetAddress: e.target.value })); setAddressSaveError(null) }}
                  placeholder="အိမ်အမှတ်၊ လမ်းအမည် / လမ်းဆုံ"
                  className="w-full border border-zinc-300 rounded-lg p-2 text-sm min-h-[60px] focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="mb-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm text-zinc-600 mb-1">အနီးစပ်ဆုံး ကားမှတ်တိုင်</label>
                  <input
                    type="text"
                    value={formData.nearestBusStop}
                    onChange={(e) => setFormData(prev => ({ ...prev, nearestBusStop: e.target.value }))}
                    placeholder="ဥပမာ — Hlaing Bus Stop"
                    className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm text-zinc-600 mb-1">အထင်အရှား အဆောက်အဦ</label>
                  <input
                    type="text"
                    value={formData.landmark}
                    onChange={(e) => setFormData(prev => ({ ...prev, landmark: e.target.value }))}
                    placeholder="ဥပမာ — City Mart နား"
                    className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              {foundCustomer && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1.5">Label</label>
                    <div className="flex gap-2">
                      {[
                        { icon: '🏠', label: 'အိမ်' },
                        { icon: '🏢', label: 'ရုံး' },
                        { icon: '📍', label: 'အခြား' },
                      ].map(opt => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setAddressLabel(opt.label)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors ${
                            addressLabel === opt.label
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'
                          }`}
                        >
                          <span style={{ fontSize: '14px' }}>{opt.icon}</span>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={isDefaultAddress} onChange={e => setIsDefaultAddress(e.target.checked)} className="w-4 h-4" />
                    Default အဖြစ် သတ်မှတ်
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveAddress}
                    disabled={addressSaving || !formData.streetAddress.trim() || !formData.township}
                    className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {addressSaving ? 'သိမ်းနေသည်...' : addressSaveSuccess ? '✓ သိမ်းပြီး' : 'လိပ်စာ သိမ်းမည်'}
                  </button>
                  {addressSaveError && (
                    <p className="text-xs text-red-600">{addressSaveError}</p>
                  )}
                </div>
              )}
            </div>
          )}
          {/* ===== ADDRESS SECTION END ===== */}

          {/* Third-party booking toggle */}
          <div>
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formData.isThirdPartyBooking}
                onChange={(e) => update('isThirdPartyBooking', e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 border-gray-300 cursor-pointer"
              />
              <span className="text-sm text-gray-700">တစ်ခြားသူ ကိုယ်စား Booking</span>
            </label>
            {formData.isThirdPartyBooking && (
              <div className="mt-3 pl-6 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">
                    ကိုယ်စားလူ အမည် <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.contactName}
                    onChange={(e) => update('contactName', e.target.value)}
                    placeholder="ကိုယ်စားလူ အမည်"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">
                    ကိုယ်စားလူ ဖုန်း
                  </label>
                  <input
                    type="tel"
                    value={formData.contactPhone}
                    onChange={(e) => update('contactPhone', e.target.value)}
                    placeholder="09xxxxxxxxx"
                    className={inputCls}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Special notes */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">သန့်ရှင်းရေး ညွှန်ကြားချက်</label>
            <textarea
              value={formData.specialNotes}
              onChange={(e) => update('specialNotes', e.target.value)}
              placeholder="ဥပမာ — ဖိနပ်ချွတ်ရမယ်၊ ကြောင်ရှိတယ်၊ ၃ လွှာ လှေကားတက်ရမယ်"
              rows={2}
              className={inputCls}
            />
          </div>
        </div>
      )}

      {/* ── STEP 2: ဝန်ဆောင်မှု ရွေးချယ်ပါ ─────────────────────────────────────── */}
      {currentStep === 2 && (
        <div className="p-6 space-y-1">

          {/* ── Section A: ရက်စွဲနှင့် အချိန် ── */}
          <SectionDivider label="ရက်စွဲနှင့် အချိန်" />
          <div className="space-y-3 pb-4">
            {/* Date picker */}
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">
                ရက်စွဲ <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={formData.date}
                min={getMinBookingDate()}
                onChange={(e) => { update('date', e.target.value); setDateInfo(null) }}
                className={inputCls}
              />
              {isPast1PM && (
                <p className="mt-1 text-xs text-red-600">
                  နေ့လည် ၁ နာရီ ကျော်ပါပြီ — Same-day order မတင်နိုင်တော့ပါ
                </p>
              )}
            </div>

            {/* Date warning badges */}
            {formData.date && (
              <div className="flex flex-wrap gap-2">
                {/* Same-day: check client-side */}
                {!isPast1PM && formData.date === getToday() && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                    ⚡ Same-day (+10,000 ကျပ်)
                  </span>
                )}
                {/* Holiday: from API */}
                {dateInfo?.is_holiday && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-700">
                    🏛 ရုံးပိတ်ရက် — {dateInfo.holiday_name} (+10,000 ကျပ်)
                  </span>
                )}
                {/* Weekend: client-side, only show if not also a holiday */}
                {!dateInfo?.is_holiday && isWeekendDate(formData.date) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                    📅 စနေ/တနင်္ဂနွေ နှုန်း
                  </span>
                )}
              </div>
            )}

            {/* Shift toggle — hidden for 8hr service */}
            {is8hr ? (
              <div className="px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-600">
                တစ်နေ့တာ — 9:00 AM – 5:00 PM
              </div>
            ) : (
              <TogglePair
                options={[
                  { value: 'morning', label: 'မနက်ဆိုင်း', subLabel: '9:00 AM – 12:00 PM' },
                  { value: 'noon', label: 'နေ့ဆိုင်း', subLabel: '2:00 PM – 5:00 PM' },
                ]}
                value={formData.shift}
                onChange={(v) => update('shift', v)}
              />
            )}
          </div>

          {/* ── Section B: ဝန်ဆောင်မှု ── */}
          <SectionDivider label="ဝန်ဆောင်မှု ရွေးချယ်ပါ" />
          <div className="pb-4">
            {/* Bug 1 fix: all services rendered, grid-cols-2 shows up to 4 cards (2 rows) */}
            <div className="grid grid-cols-2 gap-2">
              {services.map((svc) => {
                const price = getDisplayPrice(svc)
                const selected = formData.serviceId === svc.id
                const svcDisabled =
                  lockedPackageServiceId !== null && svc.id !== lockedPackageServiceId
                return (
                  <button
                    key={svc.id}
                    type="button"
                    disabled={svcDisabled}
                    onClick={() => {
                      if (svcDisabled) return
                      update('serviceId', svc.id)
                      // Auto-lock shift for 8hr service (CLAUDE.md: always 9AM-5PM)
                      if (svc.duration_hours >= 8) update('shift', 'morning')
                    }}
                    className={[
                      'px-3 py-3 rounded-lg border text-left transition-colors',
                      svcDisabled
                        ? 'opacity-50 pointer-events-none cursor-not-allowed bg-gray-50 border-gray-100 text-gray-400'
                        : selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:border-blue-300',
                    ].join(' ')}
                  >
                    <div className={['text-xs font-semibold leading-snug', selected ? 'text-white' : 'text-gray-800'].join(' ')}>
                      {svc.name}
                    </div>
                    <div className={['flex items-center gap-1.5 mt-1', selected ? 'text-blue-100' : 'text-gray-400'].join(' ')}>
                      <span className="text-[10px]">{svc.duration_hours === 3 ? '၃ နာရီ' : '၈ နာရီ'}</span>
                      {svc.tier === 'vip' && (
                        <span className={['text-[10px] px-1 py-0.5 rounded font-semibold', selected ? 'bg-blue-500 text-blue-100' : 'bg-amber-100 text-amber-700'].join(' ')}>
                          VIP
                        </span>
                      )}
                    </div>
                    {/* Bug 2 fix: strikethrough only when prices differ */}
                    <div className="mt-1.5">
                      <div className={['text-sm font-bold', selected ? 'text-white' : 'text-blue-700'].join(' ')}>
                        {fmtMMK(price)}
                      </div>
                      {showStrikethrough(svc) && (
                        <div className={['text-[10px] line-through', selected ? 'text-blue-300' : 'text-gray-400'].join(' ')}>
                          {fmtMMK(svc.base_price)}
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── Section C: ထပ်ဆောင်း ── */}
          <SectionDivider label="ထပ်ဆောင်း ရွေးချယ်မှု" />
          <div className="space-y-4 pb-2">
            {/* Worker count — Fix 3: dropdown supports 1-4 workers */}
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-2">အကူ အရေအတွက်</label>
              <select
                value={formData.workerCount}
                onChange={(e) => {
                  const count = Number(e.target.value) as 1 | 2 | 3 | 4
                  setFormData((p) => ({
                    ...p,
                    workerCount: count,
                    femaleCount: count,  // default: all female whenever count changes
                  }))
                }}
                className={selectCls}
              >
                <option value={1}>1 ယောက်</option>
                <option value={2}>2 ယောက်</option>
                <option value={3}>3 ယောက်</option>
                <option value={4}>4 ယောက်</option>
              </select>
              {formData.workerCount >= 2 && svcPrice > 0 && (
                <p className="mt-1.5 text-xs text-gray-500">
                  ပထမ: {fmtMMK(svcPrice)} + ကျန် ×{formData.workerCount - 1}: {fmtMMK(Math.round(svcPrice * 0.8))} / ယောက်
                </p>
              )}
              {formData.workerCount >= 2 && (
                <p className="mt-1 text-xs text-gray-400">ဒုတိယယောက်မှစ၍ 20% လျှော့</p>
              )}
            </div>

            {/* Gender picker */}
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-2">အကူ ကျားမ</label>
              {formData.workerCount === 1 ? (
                /* Single worker: simple female / male toggle */
                <TogglePair<'female' | 'male'>
                  options={[
                    { value: 'female', label: 'Female (မ)' },
                    { value: 'male', label: 'Male (ကျား)' },
                  ]}
                  value={formData.gender}
                  onChange={(v) => update('gender', v)}
                />
              ) : (
                /* Multi-worker: choose female count; male = remainder */
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-gray-600 whitespace-nowrap">မ (Female)</label>
                    <select
                      value={formData.femaleCount}
                      onChange={(e) => update('femaleCount', Number(e.target.value))}
                      className="px-2 py-1.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                    >
                      {Array.from({ length: formData.workerCount + 1 }, (_, i) => (
                        <option key={i} value={i}>{i} ယောက်</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 whitespace-nowrap">ကျား (Male)</span>
                    <span className="text-sm font-semibold text-gray-800">
                      {formData.workerCount - formData.femaleCount} ယောက်
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Add-ons */}
            {addons.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-2">
                  ပစ္စည်း ထပ်ဆောင်း
                  {packageBookingActive && (
                    <span className="ml-2 text-violet-600 font-normal">(ပစ္စည်းကြေး သီးခြား ပေးချေရမည်)</span>
                  )}
                </label>
                <div className="space-y-2">
                  {addons.map((a) => (
                    <label
                      key={a.id}
                      className="flex items-center gap-3 px-3 py-2.5 border border-gray-200 rounded-lg cursor-pointer hover:border-blue-300 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={formData.selectedAddonIds.includes(a.id)}
                        onChange={() => toggleAddon(a.id)}
                        className="w-4 h-4 text-blue-600 rounded"
                      />
                      <span className="flex-1 text-sm text-gray-700">{a.name}</span>
                      <span className="text-sm font-medium text-gray-800">{fmtMMK(a.price)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Weekend / holiday fee note */}
          {svcPrice > 0 && (dateInfo?.is_weekend || dateInfo?.is_holiday) && (
            <div className="flex items-center gap-1.5 px-1 text-xs text-amber-700">
              <span>⚠</span>
              <span>
                {dateInfo?.is_holiday
                  ? 'ရုံးပိတ်ရက် အပိုကြေး +10,000 ကျပ်'
                  : 'စနေ/တနင်္ဂနွေ အပိုကြေး +10,000 ကျပ်'}
              </span>
            </div>
          )}

          {/* Subtotal bar — hidden when using prepaid package */}
          {svcPrice > 0 && !packageBookingActive && (
            <div className="mt-1 flex items-center justify-between px-4 py-3 bg-blue-50 border border-blue-100 rounded-lg">
              <span className="text-xs font-medium text-blue-600">ခန့်မှန်း စုစုပေါင်း</span>
              <span className="text-base font-bold text-blue-700">{fmtMMK(clientSubtotal)}</span>
            </div>
          )}
          {packageBookingActive && (
            <div className="mt-1 flex items-center justify-between px-4 py-3 bg-violet-50 border border-violet-200 rounded-lg text-sm text-violet-900">
              <span className="font-medium">Package Session (ကြိုတင်ပေးချေပြီး)</span>
              {addonsTotal > 0
                ? <span className="font-bold text-violet-800">+ ပစ္စည်း {fmtMMK(addonsTotal)}</span>
                : <span className="text-violet-600 text-xs">ပစ္စည်းမပါ — session ကြေး မကျ</span>
              }
            </div>
          )}

          {/* ── Section D: ငွေပေးချေမှု ── */}
          <SectionDivider label="ငွေပေးချေမှု" />
          <div className="space-y-3 pb-2">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">
                ငွေပေးချေနည်း <span className="text-red-500">*</span>
              </label>
              <select
                value={formData.paymentChannel}
                onChange={(e) => update('paymentChannel', e.target.value)}
                className={selectCls}
              >
                <option value="">ရွေးပါ...</option>
                {PAYMENT_CHANNELS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">
                လွှဲပြေစာ နံပါတ် (ရှိလျှင်)
              </label>
              <input
                type="text"
                value={formData.paymentRef}
                onChange={(e) => update('paymentRef', e.target.value)}
                placeholder="TXN-123456"
                className={inputCls}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 3: အတည်ပြု ──────────────────────────────────────────────────────── */}
      {currentStep === 3 && (
        <div className="p-6 space-y-4">

          {/* Booking summary */}
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Booking အချက်အလက်</span>
            </div>
            <div className="divide-y divide-gray-100 text-sm">
              {[
                ['Customer', `${formData.customerName} (${formData.phone})`],
                formData.isThirdPartyBooking && formData.contactName
                  ? ['ကိုယ်စား', [formData.contactName, formData.contactPhone].filter(Boolean).join(' ')]
                  : null,
                step3PackageSummaryRow,
                ['လိပ်စာ', [formData.streetAddress, formData.township].filter(Boolean).join(', ') || '—'],
                [
                  'ရက်စွဲ',
                  `${formData.date} (${priceBreakdown?.day_type === 'holiday'
                    ? 'ရုံးပိတ်ရက်'
                    : priceBreakdown?.day_type === 'weekend'
                      ? 'စနေ/တနင်္ဂနွေ'
                      : `${myanmarWeekdayLabel(formData.date)}နေ့`})`,
                ],
                ['အချိန်', shiftLabel],
                ['ဝန်ဆောင်မှု', selectedSvc ? `${selectedSvc.name} (${selectedSvc.duration_hours === 3 ? '၃ နာရီ' : '၈ နာရီ'})` : '—'],
                ['အကူ', formData.workerCount === 1
                  ? `${formData.workerCount} ယောက် — ${formData.gender === 'female' ? 'Female (မ)' : 'Male (ကျား)'}`
                  : `${formData.workerCount} ယောက် — မ ${formData.femaleCount} ယောက်, ကျား ${formData.workerCount - formData.femaleCount} ယောက်`],
                ['ပစ္စည်း', selectedAddonNames.length > 0 ? selectedAddonNames.join(', ') : 'မရှိ'],
                ['ငွေပေးချေနည်း', formData.paymentChannel || '—'],
                formData.paymentRef ? ['Payment Ref', formData.paymentRef] : null,
                formData.specialNotes ? ['မှတ်ချက်', formData.specialNotes] : null,
              ]
                .filter(Boolean)
                .map((row) => {
                  const [label, value] = row as [string, string]
                  return (
                    <div key={label} className="flex gap-2 px-4 py-2.5">
                      <span className="text-xs text-gray-400 w-28 flex-shrink-0">{label}</span>
                      <span className="text-xs text-gray-800 font-medium">{value}</span>
                    </div>
                  )
                })}
            </div>
          </div>

          {/* Price breakdown */}
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">စျေးနှုန်း အသေးစိတ်</span>
            </div>
            {priceLoading && !packageBookingActive ? (
              <div className="flex items-center justify-center py-8 gap-2 text-gray-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">တွက်ချက်နေသည်…</span>
              </div>
            ) : priceBreakdown && packageBookingActive ? (
              <div className="divide-y divide-gray-100">
                <div className="flex justify-between items-center px-4 py-2.5">
                  <span className="text-xs text-gray-600">Package Session (ကြိုတင်ပေးချေပြီး)</span>
                  <span className="text-xs font-medium text-teal-700">ကြိုတင်ပေးချေပြီး</span>
                </div>
                {priceBreakdown.addon_fees > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    <span className="text-xs text-gray-600">ပစ္စည်းထပ်ဆောင်း</span>
                    <span className="text-xs font-medium text-gray-900">{fmtMMK(priceBreakdown.addon_fees)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center px-4 py-3 bg-gray-50">
                  <span className="text-sm font-bold text-gray-900">
                    {priceBreakdown.addon_fees > 0 ? 'ထပ်ဆောင်း ကုန်ကျစရိတ်' : 'စုစုပေါင်း'}
                  </span>
                  <span className="text-xl font-bold text-blue-600">
                    {priceBreakdown.addon_fees > 0 ? fmtMMK(priceBreakdown.addon_fees) : 'ကြိုတင်ပေးချေပြီး'}
                  </span>
                </div>
              </div>
            ) : priceBreakdown ? (
              <div className="divide-y divide-gray-100">
                {/* Only render rows with value > 0 */}
                {priceBreakdown.service_fee > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    <span className="text-xs text-gray-600">
                      ဝန်ဆောင်ခ
                      {priceBreakdown.day_type !== 'weekday' && (
                        <span className="ml-1 text-[10px] text-orange-500">
                          {/* Fix 5: Myanmar only — no English 'Weekend' */}
                          ({priceBreakdown.day_type === 'holiday' ? 'ရုံးပိတ်ရက်' : 'စနေ/တနင်္ဂနွေ'} နှုန်း)
                        </span>
                      )}
                    </span>
                    <span className="text-xs font-medium text-gray-900">{fmtMMK(priceBreakdown.service_fee)}</span>
                  </div>
                )}
                {priceBreakdown.second_worker_fee > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    {/* Fix 3+5: show count of additional workers */}
                    <span className="text-xs text-gray-600">
                      ထပ်ဆောင်း အကူ{' '}
                      <span className="text-green-600">
                        (20% လျှော့{formData.workerCount > 2 ? ` ×${formData.workerCount - 1} ယောက်` : ''})
                      </span>
                    </span>
                    <span className="text-xs font-medium text-gray-900">{fmtMMK(priceBreakdown.second_worker_fee)}</span>
                  </div>
                )}
                {priceBreakdown.addon_fees > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    <span className="text-xs text-gray-600">ထပ်ဆောင်း ပစ္စည်း</span>
                    <span className="text-xs font-medium text-gray-900">{fmtMMK(priceBreakdown.addon_fees)}</span>
                  </div>
                )}
                {priceBreakdown.holiday_fee > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    {/* Fix 3: use fee_label from API ('ရုံးပိတ်ရက် အပိုကြေး' | 'စနေ/တနင်္ဂနွေ အပိုကြေး') */}
                    <span className="text-xs text-orange-700">
                      {priceBreakdown.fee_label || 'အပိုကြေး'}
                    </span>
                    <span className="text-xs font-medium text-orange-700">{fmtMMK(priceBreakdown.holiday_fee)}</span>
                  </div>
                )}
                {priceBreakdown.urgent_fee > 0 && (
                  <div className="flex justify-between items-center px-4 py-2.5">
                    {/* Fix 5: Myanmar label for urgent fee */}
                    <span className="text-xs text-red-600">⚡ ရက်ချင်းတူ အပိုကြေး</span>
                    <span className="text-xs font-medium text-red-600">{fmtMMK(priceBreakdown.urgent_fee)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center px-4 py-3 bg-gray-50">
                  <span className="text-sm font-bold text-gray-900">စုစုပေါင်း</span>
                  <span className="text-xl font-bold text-blue-600">{fmtMMK(priceBreakdown.total)}</span>
                </div>
              </div>
            ) : (
              <div className="px-4 py-6 text-center text-sm text-gray-400">
                စျေးနှုန်း မရရှိပါ —{' '}
                <button type="button" onClick={fetchPriceBreakdown} className="text-blue-600 underline">
                  ထပ်ကြိုးစားပါ
                </button>
              </div>
            )}
          </div>

          {submitError && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {submitError}
            </div>
          )}
        </div>
      )}

      {/* ── Step error ────────────────────────────────────────────────────────────── */}
      {stepError && (
        <div className="mx-6 mb-3 px-4 py-2.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {stepError}
        </div>
      )}

      {/* ── Navigation buttons ────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50">
        <button
          type="button"
          onClick={currentStep === 1 ? onClose : handleBack}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          {currentStep === 1 ? 'ပိတ်မည်' : 'နောက်သို့'}
        </button>

        {currentStep < 3 ? (
          <button
            type="button"
            onClick={handleNext}
            className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            ရှေ့ဆက်မည်
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={
              isPending ||
              (!packageBookingActive && (priceLoading || !priceBreakdown))
            }
            className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                တင်နေသည်…
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Booking တင်မည်
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}
