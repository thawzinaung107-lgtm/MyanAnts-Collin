'use client'

import { useState, useEffect, useCallback, useTransition, useRef } from 'react'
import {
  Search, Building2, Landmark, MapPin, Bus, User, Users,
  Calendar, Clock, Package, ChevronDown, Loader2,
} from 'lucide-react'
import type { Service, Addon, CustomerPackage } from '@/types/database'
import { createAdminBookingAction, createCustomerAddress } from '../actions'
import { sanitizePhone } from '@/lib/phone-utils'

const getMyanmarNow = () => {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Yangon' }))
}

const formatDateStr = (d: Date) => {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const getDefaultDate = () => {
  const mm = getMyanmarNow()
  if (mm.getHours() >= 13) {
    mm.setDate(mm.getDate() + 1)
  }
  return formatDateStr(mm)
}

/** Inlined from booking-engine — pure fn, no DB call.
 *  DO NOT import booking-engine here: it pulls supabaseAdmin into the client bundle. */
function violates48HrRule(date: string, durationHours: number): boolean {
  if (durationHours < 8) return false
  const serviceStart = new Date(`${date}T09:00:00`).getTime()
  const hoursUntil = (serviceStart - Date.now()) / 36e5
  return hoursUntil < 48
}

// ── Township lists ─────────────────────────────────────────────────────────────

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

// ── Types ──────────────────────────────────────────────────────────────────────

interface CustomerLookup {
  id: string
  name: string
  phone: string
  township: string | null
  address: string | null
  notes: string | null
  branch: string | null
}

interface PricePreview {
  basePrice: number
  urgentFee: number
  holidayFee: number
  addonsTotal: number
  discount: number
  totalPrice: number
  isWeekend: boolean
  isHoliday: boolean
  isSameDay: boolean
  holidayName?: string
  packageSessionsLeft?: number
  sessionLabel?: string
}

interface Props {
  services: Service[]
  addons: Addon[]
  initialPhone?: string
  initialPackageId?: string | null
}

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)
const fmtMMK = (n: number) => `${fmt(n)} ကျပ်`
const PAYMENT_CHANNELS = ['KBZPay', 'WavePay', 'CB Pay', 'Cash', 'Bank Transfer'] as const

/**
 * When to run customer lookup after sanitizePhone.
 * - 09… length 8–11: normal Myanmar mobile (09 + 6–9 subscriber digits).
 * - 9… but not 09… length 8–10: same numbers when a tel control dropped the leading 0
 *   (e.g. 098888888 → 98888888) or DB-style without 0 prefix.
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

// ── Debounce ───────────────────────────────────────────────────────────────────

function useDebounce<T>(value: T, delay: number): T {
  const [d, setD] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setD(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return d
}

// ── Shared input class ─────────────────────────────────────────────────────────

const inputCls =
  'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white ' +
  'focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 ' +
  'placeholder:text-gray-400 text-gray-900'

const selectCls =
  'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white ' +
  'focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 ' +
  'text-gray-900 cursor-pointer'

// ── Section header ─────────────────────────────────────────────────────────────

function SectionHead({ label }: { label: string }) {
  return (
    <div className="pb-2 mb-4 border-b border-gray-100">
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{label}</h3>
    </div>
  )
}

// ── Skeleton loader for service cards ─────────────────────────────────────────

function ServiceSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-16 rounded-lg bg-gray-100 animate-pulse" />
      ))}
    </div>
  )
}

// ── Component ──────────────────────────────────────────────────────────────────

export default function NewBookingForm({ services, addons, initialPhone = '', initialPackageId = null }: Props) {
  const isPast1PM = getMyanmarNow().getHours() >= 13
  const minBookableDate = getDefaultDate()
  const todayDate = formatDateStr(getMyanmarNow())

  // ── Customer ──
  const [phone, setPhone] = useState(initialPhone)
  const [customerName, setCustomerName] = useState('')
  const [branch, setBranch] = useState<'yangon' | 'mandalay'>('yangon')
  const [township, setTownship] = useState('')
  const [addressLabel, setAddressLabel] = useState<'အိမ်' | 'ရုံး' | 'အခြား'>('အိမ်')
  const [streetAddress, setStreetAddress] = useState('')
  const [busStop, setBusStop] = useState('')
  const [landmark, setLandmark] = useState('')
  const [specialNotes, setSpecialNotes] = useState('')
  const [gender, setGender] = useState<'female' | 'male'>('female')

  // ── Lookup ──
  const [customer, setCustomer] = useState<CustomerLookup | null>(null)
  const [customerPackages, setCustomerPackages] = useState<CustomerPackage[]>([])
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupDone, setLookupDone] = useState(false)
  const lookupRequestIdRef = useRef(0)

  // ── Booking ──
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [date, setDate] = useState(getDefaultDate())
  const [shift, setShift] = useState<'morning' | 'noon'>('morning')
  const [teamSize, setTeamSize] = useState(1)
  const [selectedAddons, setSelectedAddons] = useState<Set<string>>(new Set())
  const [paymentChannel, setPaymentChannel] = useState('')
  const [paymentRef, setPaymentRef] = useState('')

  // ── Package ──
  const [bookingType, setBookingType] = useState<'onetime' | 'package'>('onetime')
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null)
  const activePackage = customerPackages.find((p) => p.id === selectedPackageId) ?? null

  // ── Price preview ──
  const [pricePreview, setPricePreview] = useState<PricePreview | null>(null)
  const [priceLoading, setPriceLoading] = useState(false)

  // ── Submit ──
  const [isPending, startTransition] = useTransition()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [successBookingNumber, setSuccessBookingNumber] = useState<string | null>(null)

  // ── Derived ──
  const selectedService = services.find((s) => s.id === serviceId) ?? null
  const addonsTotal = addons
    .filter((a) => selectedAddons.has(a.id))
    .reduce((sum, a) => sum + a.price, 0)
  const shows48HrWarning = selectedService ? violates48HrRule(date, selectedService.duration_hours) : false
  const townshipList = TOWNSHIPS[branch]
  const packageModeEnabled = bookingType === 'package' && !!activePackage

  // ── Branch change resets township ──
  const handleBranchChange = (b: 'yangon' | 'mandalay') => {
    setBranch(b)
    setTownship('')
  }

  // ── Phone lookup (API accepts digits; route matches DB variants) ──
  const lookupCustomer = useCallback(async (p: string) => {
    const digits = sanitizePhone(p)
    if (!shouldTriggerCustomerLookup(digits)) return
    const requestId = ++lookupRequestIdRef.current
    setLookingUp(true)
    setLookupDone(false)
    setCustomer(null)
    setCustomerPackages([])
    setBookingType('onetime')
    setSelectedPackageId(null)
    try {
      const res = await fetch(
        `/api/admin/customer-lookup?phone=${encodeURIComponent(digits)}`,
        { cache: 'no-store' },
      )
      const data = await res.json()
      if (requestId !== lookupRequestIdRef.current) return
      if (data.customer) {
        setCustomer(data.customer)
        setCustomerPackages(data.packages ?? [])
        setBookingType('onetime')
        setSelectedPackageId(null)
        setCustomerName(data.customer.name ?? '')
        if (data.customer.branch) setBranch(data.customer.branch as 'yangon' | 'mandalay')
        const saved = data.customer.township ?? ''
        const list = data.customer.branch === 'mandalay' ? TOWNSHIPS.mandalay : TOWNSHIPS.yangon
        if (list.includes(saved)) setTownship(saved)
        if (data.customer.address) setStreetAddress(data.customer.address.split(' | ')[0] ?? '')
      }
    } catch {
      // network / parse error — treat as no match for UI
    } finally {
      if (requestId !== lookupRequestIdRef.current) return
      setLookingUp(false)
      setLookupDone(true)
    }
  }, [])

  // ── Keep selected package valid and sync service when package mode enabled ──
  useEffect(() => {
    if (!customerPackages.length) {
      setBookingType('onetime')
      setSelectedPackageId(null)
      return
    }
    if (bookingType === 'package') {
      const picked =
        customerPackages.find((p) => p.id === selectedPackageId) ??
        customerPackages.find((p) => p.service_id === serviceId) ??
        customerPackages[0]
      if (picked && picked.id !== selectedPackageId) setSelectedPackageId(picked.id)
      if (picked && picked.service_id !== serviceId) setServiceId(picked.service_id)
    }
  }, [bookingType, customerPackages, selectedPackageId, serviceId])

  const debouncedPhone = useDebounce(phone, 500)

  // ── Auto lookup: debounced, 09 + 9–11 digits (debounced must match live input) ──
  useEffect(() => {
    const live = sanitizePhone(phone)
    if (live.length === 0) {
      setLookupDone(false)
      setCustomer(null)
      setCustomerPackages([])
      setBookingType('onetime')
      setSelectedPackageId(null)
      return
    }
    const d = sanitizePhone(debouncedPhone)
    if (d !== live) return
    if (!shouldTriggerCustomerLookup(d)) {
      setLookupDone(false)
      setCustomer(null)
      setCustomerPackages([])
      setBookingType('onetime')
      setSelectedPackageId(null)
      return
    }
    lookupCustomer(debouncedPhone)
  }, [debouncedPhone, phone, lookupCustomer])

  // ── Auto-select package from URL param after lookup ──
  useEffect(() => {
    if (!initialPackageId || !lookupDone || !customerPackages.length) return
    const pkg = customerPackages.find((p) => p.id === initialPackageId)
    if (pkg) {
      setBookingType('package')
      setSelectedPackageId(pkg.id)
    }
  }, [lookupDone, customerPackages, initialPackageId])

  // ── Price preview ──
  const debouncedDate = useDebounce(date, 400)
  useEffect(() => {
    if (!serviceId || !debouncedDate) { setPricePreview(null); return }
    setPriceLoading(true)
    fetch('/api/admin/price-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        booking_date: debouncedDate.trim(),
        worker_count: teamSize,
        addon_ids: Array.from(selectedAddons),
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        // API returns snake_case: { breakdown: { service_fee, second_worker_fee, addon_fees,
        // holiday_fee, urgent_fee, total }, is_weekend, is_holiday, is_same_day, holiday_name }
        const breakdown = data?.breakdown
        if (breakdown) {
          const baseWithWorkers =
            (breakdown?.service_fee ?? 0) + (breakdown?.second_worker_fee ?? 0)
          setPricePreview({
            basePrice: baseWithWorkers,
            urgentFee: breakdown?.urgent_fee ?? 0,
            holidayFee: breakdown?.holiday_fee ?? 0,
            addonsTotal: breakdown?.addon_fees ?? 0,
            discount: 0,
            totalPrice: breakdown?.total ?? 0,
            isWeekend: data?.is_weekend ?? false,
            isHoliday: data?.is_holiday ?? false,
            isSameDay: data?.is_same_day ?? false,
            holidayName: data?.holiday_name,
          })
        } else {
          setPricePreview(null)
        }
      })
      .catch(() => setPricePreview(null))
      .finally(() => setPriceLoading(false))
  }, [serviceId, debouncedDate, teamSize, addonsTotal, customer?.id, packageModeEnabled])

  // ── Addon toggle ──
  const toggleAddon = (id: string) =>
    setSelectedAddons((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  // ── Build composite address ──
  function buildAddress(): string {
    return [
      streetAddress.trim(),
      busStop.trim() ? `ကားမှတ်တိုင်: ${busStop.trim()}` : '',
      landmark.trim() ? `အနီး: ${landmark.trim()}` : '',
    ].filter(Boolean).join(' | ')
  }

  // ── Submit ──
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    if (!sanitizePhone(phone) || !serviceId || !date || !shift || !branch) {
      setSubmitError('ဖြည့်ရမည့် အချက်များ ပြည့်စုံမသည်'); return
    }
    if (!streetAddress.trim()) {
      setSubmitError('လိပ်စာ ဖြည့်ပေးပါ (အိမ်အမှတ်၊ လမ်း)'); return
    }
    if (shows48HrWarning) {
      setSubmitError('8 နာရီ service အတွက် ၄၈ နာရီ ကြိုတင် Book မှ ဖြစ်မည်'); return
    }
    if (!pricePreview) {
      setSubmitError('စျေးနှုန်း တွက်ချက်နေသည် — ခဏစောင့်ပေးပါ'); return
    }
    if (!paymentChannel) {
      setSubmitError('ငွေပေးချေနည်း ရွေးပေးပါ'); return
    }

    const genderNote = `[အကူ: ${gender === 'female' ? 'Female' : 'Male'}]`
    const fullNotes = [genderNote, specialNotes.trim()].filter(Boolean).join(' | ')

    const now = getMyanmarNow()
    const todayStr = formatDateStr(now)
    if (date === todayStr && now.getHours() >= 13) {
      alert('1PM ကျော်ပြီးဖြစ်တဲ့အတွက် ဒီနေ့ order တင်လို့ မရပါ')
      return
    }

    const fd = new FormData()
    fd.set('phone', sanitizePhone(phone))
    fd.set('customerName', customerName.trim() || 'Admin Customer')
    fd.set('serviceId', serviceId)
    fd.set('date', date)
    fd.set('shift', shift)
    fd.set('teamSize', String(teamSize))
    fd.set('addonsTotal', String(addonsTotal))
    fd.set('township', township)
    fd.set('address', buildAddress())
    fd.set('branch', branch)
    fd.set('totalPrice', String(pricePreview.totalPrice))
    fd.set('basePrice', String(pricePreview.basePrice))
    fd.set('urgentFee', String(pricePreview.urgentFee))
    fd.set('holidayFee', String(pricePreview.holidayFee))
    fd.set('discount', String(pricePreview.discount))
    fd.set('packageId', packageModeEnabled ? activePackage?.id ?? 'none' : 'none')
    fd.set('addonIds', JSON.stringify(Array.from(selectedAddons)))
    fd.set('sessionLabel', pricePreview.sessionLabel ?? 'none')
    fd.set('specialNotes', fullNotes)
    fd.set('paymentChannel', paymentChannel)
    fd.set('paymentRef', paymentRef.trim())

    startTransition(async () => {
      try {
        const result = await createAdminBookingAction(fd)
        // Save labelled address to customer_addresses table
        const builtAddress = buildAddress()
        if (builtAddress) {
          await createCustomerAddress({
            customer_id: result.customerId,
            label: addressLabel,
            address: builtAddress,
            township: township || null,
            is_default: true,
          })
        }
        setSuccessBookingNumber(result.bookingNumber)
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Booking မဖန်တီးနိုင်ပါ')
      }
    })
  }

  // ── Reset ──
  function resetForm() {
    setSuccessBookingNumber(null)
    setPhone(''); setCustomerName(''); setBranch('yangon'); setTownship('')
    setAddressLabel('အိမ်'); setStreetAddress(''); setBusStop(''); setLandmark(''); setSpecialNotes('')
    setGender('female'); setCustomer(null); setCustomerPackages([]); setBookingType('onetime'); setSelectedPackageId(null)
    setPaymentChannel(''); setPaymentRef('')
    setDate(''); setShift('morning'); setTeamSize(1); setSelectedAddons(new Set())
    setPricePreview(null); setLookupDone(false)
  }

  // ── Success ───────────────────────────────────────────────────────────────────

  if (successBookingNumber) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-10 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto">
          <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-gray-900">Booking ဖန်တီးပြီးပါပြီ</h2>
        <div className="inline-block bg-gray-50 border border-gray-200 rounded-lg px-6 py-3">
          <p className="text-xs text-gray-400 mb-1">Booking Number</p>
          <p className="text-xl font-mono font-bold text-gray-900">{successBookingNumber}</p>
        </div>
        <div className="flex gap-3 justify-center pt-2">
          <button
            onClick={resetForm}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Booking အသစ် ထပ်ဖန်တီးမည်
          </button>
          <a href="/admin" className="px-4 py-2 bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors">
            Dashboard သို့ ပြန်သွားမည်
          </a>
        </div>
      </div>
    )
  }

  // ── Form ──────────────────────────────────────────────────────────────────────

  return (
    <form onSubmit={handleSubmit} className="space-y-0 bg-white rounded-xl border border-gray-200 overflow-hidden">

      {/* ── Section: Customer ─────────────────────────────────────────────────── */}
      <div className="p-6 border-b border-gray-100">
        <SectionHead label="Customer အချက်အလက်" />

        {/* Row 1: Phone + Search + Name */}
        <div className="grid grid-cols-12 gap-3 mb-3">
          <div className="col-span-4">
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              ဖုန်းနံပါတ် <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={11}
              value={phone}
              onChange={(e) => {
                const v = sanitizePhone(e.target.value).slice(0, 11)
                setPhone(v)
                setLookupDone(false)
              }}
              onBlur={(e) => lookupCustomer(sanitizePhone(e.target.value))}
              placeholder="09xxxxxxxxx"
              required
              className={inputCls}
            />
          </div>
          <div className="col-span-2 flex items-end">
            <button
              type="button"
              onClick={() => lookupCustomer(phone)}
              disabled={lookingUp}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-sm
                bg-gray-900 hover:bg-gray-700 text-white rounded-lg transition-colors
                disabled:opacity-50 font-medium"
            >
              {lookingUp
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <Search className="w-3.5 h-3.5" />}
              {lookingUp ? 'ရှာနေ…' : 'ရှာမည်'}
            </button>
          </div>
          <div className="col-span-6">
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Customer အမည်</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="အမည် ထည့်ပါ"
              className={inputCls}
            />
          </div>
        </div>

        {/* Lookup result */}
        {lookupDone && customer && (
          <div className="rounded-lg px-3 py-2 text-xs mb-3 flex items-center gap-2 bg-green-50 border border-green-200 text-green-700">
            Customer တွေ့ပါပြီ — {customer.name}
          </div>
        )}
        {lookupDone &&
          !customer &&
          !lookingUp &&
          sanitizePhone(phone).length > 0 &&
          shouldTriggerCustomerLookup(sanitizePhone(phone)) && (
            <div className="rounded-lg px-3 py-2 text-xs mb-3 bg-amber-50 border border-amber-200 text-amber-900">
              Customer မတွေ့ပါ
            </div>
          )}

        {/* Package banner */}
        {customerPackages.length > 0 && (
          <div className="bg-violet-50 border border-violet-200 rounded-lg px-3 py-2 text-xs text-violet-800 mb-3 space-y-0.5">
            <p className="font-semibold flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" /> Active Package(s)
            </p>
            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setBookingType('onetime')}
                className={`px-2 py-1 rounded text-[11px] font-medium ${
                  bookingType === 'onetime' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-300 text-zinc-600'
                }`}
              >
                1-time Booking
              </button>
              <button
                type="button"
                onClick={() => setBookingType('package')}
                className={`px-2 py-1 rounded text-[11px] font-medium ${
                  bookingType === 'package' ? 'bg-violet-700 text-white' : 'bg-white border border-violet-300 text-violet-700'
                }`}
              >
                Package Session
              </button>
            </div>
            {customerPackages.map((pkg) => (
              <button
                type="button"
                key={pkg.id}
                onClick={() => {
                  setBookingType('package')
                  setSelectedPackageId(pkg.id)
                  setServiceId(pkg.service_id)
                }}
                className={`block w-full text-left rounded px-1.5 py-1 ${
                  selectedPackageId === pkg.id && bookingType === 'package'
                    ? 'font-semibold text-violet-900 bg-white border border-violet-200'
                    : pkg.service_id === serviceId
                      ? 'text-violet-800'
                      : 'text-violet-700'
                }`}
              >
                {pkg.package_name} — {pkg.remaining_sessions}/{pkg.total_sessions} sessions
              </button>
            ))}
          </div>
        )}

        {/* Row 2: Branch + Township + Street address */}
        <div className="grid grid-cols-12 gap-3 mb-3">
          <div className="col-span-3">
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Branch</label>
            <div className="flex rounded-lg border border-gray-200 overflow-hidden">
              {(['yangon', 'mandalay'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleBranchChange(b)}
                  className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs font-medium transition-colors ${
                    branch === b
                      ? 'bg-gray-900 text-white'
                      : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {b === 'yangon'
                    ? <><Building2 className="w-3 h-3" /> YGN</>
                    : <><Landmark className="w-3 h-3" /> MDY</>}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-3">
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              Township <span className="text-red-500">*</span>
            </label>
            <select value={township} onChange={(e) => setTownship(e.target.value)} required className={selectCls}>
              <option value="">— ရွေးပါ —</option>
              {townshipList.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="col-span-6">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-gray-600">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  လိပ်စာ (အိမ်အမှတ်, လမ်း, ရပ်ကွက်) <span className="text-red-500">*</span>
                </span>
              </label>
              <div className="flex rounded-md border border-gray-200 overflow-hidden text-xs">
                {(['အိမ်', 'ရုံး', 'အခြား'] as const).map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setAddressLabel(lbl)}
                    className={`px-2 py-0.5 font-medium transition-colors ${
                      addressLabel === lbl
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              value={streetAddress}
              onChange={(e) => setStreetAddress(e.target.value)}
              placeholder="ဥ.မ. အမှတ် ၁၂၃, ကမ္ဘာအောင်လမ်း, ရပ်ကွက် ၅"
              required
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 3: Bus stop + Landmark (optional) */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5 flex items-center gap-1">
              <Bus className="w-3 h-3" /> အနီးစပ်ဆုံး ကားမှတ်တိုင်
              <span className="text-gray-400 font-normal ml-1">(optional)</span>
            </label>
            <input
              type="text"
              value={busStop}
              onChange={(e) => setBusStop(e.target.value)}
              placeholder="ဥ.မ. Hlaing Bus Stop"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5 flex items-center gap-1">
              <Landmark className="w-3 h-3" /> အနီးအနားရှိ နေရာ
              <span className="text-gray-400 font-normal ml-1">(optional)</span>
            </label>
            <input
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="ဥ.မ. City Mart နားက"
              className={inputCls}
            />
          </div>
        </div>
      </div>

      {/* ── Section: Service ──────────────────────────────────────────────────── */}
      <div className="p-6 border-b border-gray-100">
        <SectionHead label="ဝန်ဆောင်မှု ရွေးချယ်ခြင်း" />

        {/* Service cards — FIXED: no false loading check; services come from SSR props */}
        {services.length === 0 ? (
          <ServiceSkeleton />
        ) : (
          <div className="grid grid-cols-2 gap-2 mb-4">
            {services.map((svc) => {
              const isSelected = serviceId === svc.id
              const isVip = svc.tier === 'vip'
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => setServiceId(svc.id)}
                  className={`text-left px-4 py-3 rounded-lg border-l-4 border border-gray-200 transition-all ${
                    isSelected
                      ? isVip
                        ? 'border-l-amber-400 bg-amber-50 border-amber-200'
                        : 'border-l-blue-500 bg-blue-50 border-blue-200'
                      : 'border-l-transparent hover:border-l-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-semibold ${
                      isSelected ? (isVip ? 'text-amber-800' : 'text-blue-800') : 'text-gray-800'
                    }`}>
                      {svc.name}
                    </span>
                    {isVip && (
                      <span className="text-xs px-1.5 py-0.5 rounded font-medium bg-amber-100 text-amber-700">VIP</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {svc.duration_hours} နာရီ · {fmtMMK(svc.base_price)}
                    {svc.weekend_price ? ` / WE: ${fmtMMK(svc.weekend_price)}` : ''}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* Row: Gender + Team size + Date + Shift */}
        <div className="grid grid-cols-4 gap-3">
          {/* Gender dropdown */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 flex items-center gap-1">
              <User className="w-3 h-3" /> အကူ အမျိုးအစား
            </label>
            <div className="relative">
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'female' | 'male')}
                className={selectCls}
              >
                <option value="female">Female (အမျိုးသမီး)</option>
                <option value="male">Male (အမျိုးသား)</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Team size */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 flex items-center gap-1">
              <Users className="w-3 h-3" /> အကူ ဦးရေ
            </label>
            <div className="flex rounded-lg border border-gray-200 overflow-hidden">
              {[1, 2].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTeamSize(n)}
                  className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs font-medium transition-colors ${
                    teamSize === n
                      ? 'bg-gray-900 text-white'
                      : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {n === 1
                    ? <><User className="w-3 h-3" /> ၁ ဦး</>
                    : <><Users className="w-3 h-3" /> ၂ ဦး</>}
                </button>
              ))}
            </div>
          </div>

          {/* Date */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> ဝန်ဆောင်မှုရက် <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              min={minBookableDate}
              required
              className={inputCls}
            />
            {isPast1PM && (
              <p className="text-xs text-red-600 mt-1">
                နေ့လည် ၁ နာရီ ကျော်ပါပြီ — Same-day order မတင်နိုင်တော့ပါ
              </p>
            )}
          </div>

          {/* Shift */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Shift <span className="text-red-500">*</span>
            </label>
            <div className="flex rounded-lg border border-gray-200 overflow-hidden">
              {(['morning', 'noon'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShift(s)}
                  className={`flex-1 py-2 text-xs font-medium transition-colors ${
                    shift === s
                      ? 'bg-gray-900 text-white'
                      : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {s === 'morning' ? '9 AM' : '2 PM'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 48hr warning */}
        {shows48HrWarning && date && (
          <div className="mt-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-700">
            8 နာရီ service = ၄၈ နာရီ ကြိုတင် Book လိုအပ်သည်။ ကျေးဇူးပြု၍ ရက်ပြောင်းပါ။
          </div>
        )}
      </div>

      {/* ── Section: Add-ons ──────────────────────────────────────────────────── */}
      {addons.length > 0 && (
        <div className="p-6 border-b border-gray-100">
          <SectionHead label="ထပ်ဆောင်း ပစ္စည်း" />
          <div className="grid grid-cols-3 gap-2">
            {addons.map((addon) => {
              const checked = selectedAddons.has(addon.id)
              return (
                <label
                  key={addon.id}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-all ${
                    checked
                      ? 'border-blue-300 bg-blue-50'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAddon(addon.id)}
                    className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className={`text-xs font-medium block ${checked ? 'text-blue-900' : 'text-gray-700'}`}>
                      {addon.name}
                    </span>
                    <span className="text-xs text-gray-400">+{fmtMMK(addon.price)}</span>
                  </div>
                </label>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Price Preview ─────────────────────────────────────────────────────── */}
      {serviceId && (
        <div className="p-6 border-b border-gray-100">
          <SectionHead label="စျေးနှုန်း" />
          {!date ? (
            <p className="text-xs text-gray-400">ရက်ရွေးပါ — စျေးနှုန်း ပေါ်လာမည်</p>
          ) : priceLoading ? (
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> တွက်ချက်နေသည်…
            </div>
          ) : pricePreview ? (
            <div className="space-y-2">
              {/* Context flags */}
              <div className="flex gap-2 flex-wrap">
                {!isPast1PM && date === todayDate && pricePreview.isSameDay && (
                  <span className="text-xs px-2 py-0.5 bg-orange-100 text-orange-700 border border-orange-200 rounded-full font-medium">Same Day +10,000</span>
                )}
                {pricePreview.isWeekend && (
                  <span className="text-xs px-2 py-0.5 bg-purple-100 text-purple-700 border border-purple-200 rounded-full font-medium">Weekend Rate</span>
                )}
                {pricePreview.isHoliday && (
                  <span className="text-xs px-2 py-0.5 bg-red-100 text-red-700 border border-red-200 rounded-full font-medium">
                    {pricePreview.holidayName ?? 'Holiday'} +10,000
                  </span>
                )}
              </div>

              {/* Package banner */}
              {packageModeEnabled && activePackage && pricePreview.sessionLabel && (
                <div className="bg-violet-50 border border-violet-200 rounded-lg px-3 py-2 text-xs text-violet-700 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 flex-shrink-0" /> {pricePreview.sessionLabel}
                </div>
              )}

              {/* Line items */}
              <div className="bg-gray-50 rounded-lg px-4 py-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-gray-600">
                  <span>Base{teamSize === 2 ? ' (2-person)' : ''}</span>
                  <span className="font-medium text-gray-900">{fmtMMK(pricePreview.basePrice)}</span>
                </div>
                {pricePreview.discount > 0 && (
                  <div className="flex justify-between text-violet-600">
                    <span>Package discount</span>
                    <span>−{fmtMMK(pricePreview.discount)}</span>
                  </div>
                )}
                {pricePreview.urgentFee > 0 && (
                  <div className="flex justify-between text-orange-600">
                    <span>Urgent fee</span>
                    <span>+{fmtMMK(pricePreview.urgentFee)}</span>
                  </div>
                )}
                {pricePreview.holidayFee > 0 && (
                  <div className="flex justify-between text-red-600">
                    <span>Holiday fee</span>
                    <span>+{fmtMMK(pricePreview.holidayFee)}</span>
                  </div>
                )}
                {pricePreview.addonsTotal > 0 && (
                  <div className="flex justify-between text-gray-600">
                    <span>ထပ်ဆောင်း ပစ္စည်း</span>
                    <span>+{fmtMMK(pricePreview.addonsTotal)}</span>
                  </div>
                )}
                <div className="border-t border-gray-200 pt-2 flex justify-between items-baseline">
                  <span className="text-sm font-semibold text-gray-700">စုစုပေါင်း</span>
                  <span className="text-lg font-bold text-gray-900">{fmtMMK(pricePreview.totalPrice)}</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <div className="p-6 border-b border-gray-100">
        <SectionHead label="ငွေပေးချေမှု" />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              ငွေပေးချေနည်း <span className="text-red-500">*</span>
            </label>
            <select
              value={paymentChannel}
              onChange={(e) => setPaymentChannel(e.target.value)}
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
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="TXN-123456"
              className={inputCls}
            />
          </div>
        </div>
      </div>

      {/* ── Notes + Submit ────────────────────────────────────────────────────── */}
      <div className="p-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">သန့်ရှင်းရေး ညွှန်ကြားချက်</label>
          <textarea
            value={specialNotes}
            onChange={(e) => setSpecialNotes(e.target.value)}
            placeholder="ဥပမာ — ဖိနပ်ချွတ်ရမယ်၊ ကြောင်ရှိတယ်၊ ၃ လွှာ လှေကားတက်ရမယ်"
            rows={2}
            className={`${inputCls} resize-none`}
          />
        </div>

        {submitError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <button
          type="submit"
          disabled={isPending || shows48HrWarning || !date || !sanitizePhone(phone) || !township || !streetAddress.trim() || !pricePreview || priceLoading || !paymentChannel}
          className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed
            text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 text-sm"
        >
          {isPending ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Booking ဖန်တီးနေသည်…</>
          ) : priceLoading ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> စျေးနှုန်း တွက်နေသည်…</>
          ) : (
            'Booking ဖန်တီးမည်'
          )}
        </button>
      </div>

    </form>
  )
}
