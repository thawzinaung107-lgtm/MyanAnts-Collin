'use client'

import { useState, useEffect, useTransition } from 'react'
import type { Service } from '@/types/database'
import type { ActiveWorker } from '../actions'
import {
  getActiveWorkersAction,
  getServicesAction,
  createCustomerAction,
  createCustomerAddress,
} from '../actions'
import { PACKAGE_CATALOG, type PackageCatalogItem, getPackageByName } from '@/lib/package-catalog'
import { createPackageAction, renewSameTypePackageAction, expirePackageAction } from './actions'
import { sanitizePhone, canTriggerPackagePhoneSearch } from '@/lib/phone-utils'
import { TOWNSHIPS } from '@/lib/townships'

// ── Helpers ───────────────────────────────────────────────────────────────────

function calcExpiryDate(validityMonths: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() + validityMonths)
  return d.toISOString().split('T')[0]
}

function findServiceId(serviceType: string, services: Service[]): string | null {
  const map: Record<string, { duration: number; tier: string }> = {
    standard_3hr: { duration: 3, tier: 'standard' },
    vip_3hr: { duration: 3, tier: 'vip' },
    standard_8hr: { duration: 8, tier: 'standard' },
    vip_8hr: { duration: 8, tier: 'vip' },
  }
  const match = map[serviceType]
  if (!match) return null
  return (
    services.find((s) => s.duration_hours === match.duration && s.tier === match.tier)?.id ?? null
  )
}

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)

// ── Types ─────────────────────────────────────────────────────────────────────

interface CustomerResult {
  id: string
  name: string
  phone: string
  branch?: string | null
}

interface CustomerAddressRow {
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

interface RenewFromPackage {
  id: string
  package_name: string
  total_sessions: number
  used_sessions: number
  remaining_sessions: number
  expiry_date: string
  status: string
}

interface Props {
  onClose: () => void
  onCreated: () => void
  initialCustomer?: { id: string; name: string; phone: string }
  renewFromPackage?: RenewFromPackage
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function PackageCreateModal({ onClose, onCreated, initialCustomer, renewFromPackage }: Props) {
  const composeAddress = (street: string, nearestBusStop: string, landmark: string) =>
    [street.trim(), nearestBusStop.trim() ? `ကားမှတ်တိုင်: ${nearestBusStop.trim()}` : '', landmark.trim() ? `အနီး: ${landmark.trim()}` : '']
      .filter(Boolean)
      .join(' | ')

  const [step, setStep] = useState<1 | 2>(1)
  const [isPending, startTransition] = useTransition()

  // Step 1 state
  const [phone, setPhone] = useState('')
  const [looking, setLooking] = useState(false)
  const [customer, setCustomer] = useState<CustomerResult | null>(null)
  const [lookupDone, setLookupDone] = useState(false)
  const [selectedCatalog, setSelectedCatalog] = useState<PackageCatalogItem | null>(null)

  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerBranch, setNewCustomerBranch] = useState<'yangon' | 'mandalay'>('yangon')
  const [newCustomerTownship, setNewCustomerTownship] = useState('')
  const [newCustomerAddress, setNewCustomerAddress] = useState('')
  const [newCustomerNearestBusStop, setNewCustomerNearestBusStop] = useState('')
  const [newCustomerLandmark, setNewCustomerLandmark] = useState('')
  const [creatingCustomer, setCreatingCustomer] = useState(false)
  const [createCustomerError, setCreateCustomerError] = useState<string | null>(null)
  const [customerHasActivePackages, setCustomerHasActivePackages] = useState(false)
  /** True after lookup found no customer — show create form; hide package cards until cleared or customer saved. */
  const [showCreateForm, setShowCreateForm] = useState(false)

  const [savedAddresses, setSavedAddresses] = useState<CustomerAddressRow[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null)
  const [addingNewAddress, setAddingNewAddress] = useState(false)
  const [saveNewTownship, setSaveNewTownship] = useState('')
  const [saveNewText, setSaveNewText] = useState('')
  const [saveNewNearestBusStop, setSaveNewNearestBusStop] = useState('')
  const [saveNewLandmark, setSaveNewLandmark] = useState('')
  const [saveNewLabel, setSaveNewLabel] = useState('အိမ်')
  const [saveNewDefault, setSaveNewDefault] = useState(false)
  const [saveAddressConfirmCheck, setSaveAddressConfirmCheck] = useState(true)
  const [addressSaving, setAddressSaving] = useState(false)
  const [addressSaveError, setAddressSaveError] = useState<string | null>(null)

  const [newCustomerAddrLabel, setNewCustomerAddrLabel] = useState('အိမ်')
  const [newCustomerAddrIsDefault, setNewCustomerAddrIsDefault] = useState(false)
  const [newCustomerSaveAddressBook, setNewCustomerSaveAddressBook] = useState(true)

  // Step 2 state
  const [workers, setWorkers] = useState<ActiveWorker[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [loadingStep2, setLoadingStep2] = useState(false)
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([])
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Renew mode
  const isRenew = !!initialCustomer?.id
  const [addressExpanded, setAddressExpanded] = useState(false)
  const selectedAddress = savedAddresses.find((a) => a.id === selectedAddressId) ?? savedAddresses[0] ?? null

  // ── Pre-fill customer when opened from Package Detail "Renew" button ────────
  useEffect(() => {
    if (!initialCustomer) return
    setPhone(initialCustomer.phone)
    setCustomer(initialCustomer)
    setLookupDone(true)
    setShowCreateForm(false)
    setCustomerHasActivePackages(false)
    // Fetch saved addresses — same API + same state setters as lookupPhone()
    const cleaned = sanitizePhone(initialCustomer.phone)
    fetch(`/api/admin/customer-lookup?phone=${encodeURIComponent(cleaned)}`)
      .then((r) => r.json())
      .then((data) => {
        const addrs: CustomerAddressRow[] = Array.isArray(data.addresses) ? data.addresses : []
        setSavedAddresses(addrs)
        if (addrs.length > 0) {
          const def = addrs.find((a) => a.is_default) ?? addrs[0]
          setSelectedAddressId(def.id)
        }
      })
      .catch(() => {}) // addresses optional — leave empty on error
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Phone lookup (same API as booking form — includes packages in response)
  async function lookupPhone() {
    const cleaned = sanitizePhone(phone)
    if (!canTriggerPackagePhoneSearch(cleaned)) return
    setLooking(true)
    setCustomer(null)
    setLookupDone(false)
    setShowCreateForm(false)
    setCustomerHasActivePackages(false)
    setCreateCustomerError(null)
    setSavedAddresses([])
    setSelectedAddressId(null)
    setAddingNewAddress(false)
    setAddressSaveError(null)
    try {
      const res = await fetch(`/api/admin/customer-lookup?phone=${encodeURIComponent(cleaned)}`)
      const data = await res.json()
      const found = data.customer ?? null
      const addrs: CustomerAddressRow[] = Array.isArray(data.addresses) ? data.addresses : []
      setSavedAddresses(addrs)
      if (addrs.length > 0) {
        const def = addrs.find((a) => a.is_default) ?? addrs[0]
        setSelectedAddressId(def.id)
      } else {
        setSelectedAddressId(null)
      }
      setCustomer(found)
      if (found) {
        setShowCreateForm(false)
        const pkgs = Array.isArray(data.packages) ? data.packages : []
        setCustomerHasActivePackages(pkgs.length > 0)
      } else {
        setShowCreateForm(true)
        setCustomerHasActivePackages(false)
      }
    } catch {
      setCustomer(null)
      setCustomerHasActivePackages(false)
      setShowCreateForm(true)
      setSavedAddresses([])
    } finally {
      setLooking(false)
      setLookupDone(true)
    }
  }

  // Load workers + services when moving to step 2 (or immediately in renew mode)
  useEffect(() => {
    if (step !== 2 && !isRenew) return
    setLoadingStep2(true)
    Promise.all([getActiveWorkersAction(), getServicesAction()])
      .then(([w, s]) => {
        setWorkers(w)
        setServices(s)
      })
      .catch(console.error)
      .finally(() => setLoadingStep2(false))
  }, [step, isRenew])

  // Auto-open address section when no saved addresses (renew mode)
  useEffect(() => {
    if (!isRenew) return
    setAddressExpanded(savedAddresses.length === 0)
  }, [savedAddresses.length, isRenew])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  async function submitNewCustomer() {
    const cleanedPhone = sanitizePhone(phone)
    if (!newCustomerName.trim()) {
      setCreateCustomerError('အမည် ဖြည့်ပေးပါ')
      return
    }
    if (!canTriggerPackagePhoneSearch(cleanedPhone)) {
      setCreateCustomerError('ဖုန်း 09 နှင့် ဂဏန်း ၉ လုံးအထက် ဖြည့်ပေးပါ')
      return
    }
    if (!newCustomerTownship) {
      setCreateCustomerError('မြို့နယ် ရွေးပေးပါ')
      return
    }
    setCreateCustomerError(null)
    setCreatingCustomer(true)
    try {
      const row = await createCustomerAction({
        name: newCustomerName.trim(),
        phone: cleanedPhone,
        branch: newCustomerBranch,
        township: newCustomerTownship,
        address: newCustomerAddress.trim() || undefined,
      })
      let nextAddresses: CustomerAddressRow[] = []
      if (
        newCustomerSaveAddressBook &&
        newCustomerAddress.trim() &&
        newCustomerTownship
      ) {
        try {
          const addrRow = await createCustomerAddress({
            customer_id: row.id,
            label: newCustomerAddrLabel.trim() || 'အိမ်',
            address: composeAddress(newCustomerAddress, newCustomerNearestBusStop, newCustomerLandmark),
            township: newCustomerTownship,
            is_default: newCustomerAddrIsDefault,
          })
          nextAddresses = [addrRow as CustomerAddressRow]
          setSelectedAddressId(addrRow.id)
        } catch {
          // customer created; address row optional — ignore secondary failure
        }
      }
      setSavedAddresses(nextAddresses)
      if (nextAddresses.length === 0) {
        setSelectedAddressId(null)
      }
      setShowCreateForm(false)
      setCustomer({
        id: row.id,
        name: row.name,
        phone: row.phone,
        branch: row.branch ?? newCustomerBranch,
      })
      setCustomerHasActivePackages(false)
      setNewCustomerName('')
      setNewCustomerTownship('')
      setNewCustomerAddress('')
      setNewCustomerNearestBusStop('')
      setNewCustomerLandmark('')
      setNewCustomerBranch('yangon')
      setNewCustomerAddrLabel('အိမ်')
      setNewCustomerAddrIsDefault(false)
      setNewCustomerSaveAddressBook(true)
    } catch (err) {
      setCreateCustomerError(err instanceof Error ? err.message : 'Customer မဖန်တီးနိုင်ပါ')
    } finally {
      setCreatingCustomer(false)
    }
  }

  function customerBranchKey(): 'yangon' | 'mandalay' {
    return customer?.branch === 'mandalay' ? 'mandalay' : 'yangon'
  }

  async function handleSavePackageCustomerAddress() {
    if (!customer || !saveAddressConfirmCheck) return
    if (!saveNewTownship || !saveNewText.trim()) {
      setAddressSaveError('မြို့နယ် နှင့် လိပ်စာ ဖြည့်ပေးပါ')
      return
    }
    setAddressSaveError(null)
    setAddressSaving(true)
    try {
      const newAddr = (await createCustomerAddress({
        customer_id: customer.id,
        label: saveNewLabel.trim() || 'အိမ်',
        address: composeAddress(saveNewText, saveNewNearestBusStop, saveNewLandmark),
        township: saveNewTownship,
        is_default: saveNewDefault,
      })) as CustomerAddressRow
      setSavedAddresses((prev) =>
        newAddr.is_default
          ? prev.map((a) => ({ ...a, is_default: false })).concat([newAddr])
          : [...prev, newAddr]
      )
      setSelectedAddressId(newAddr.id)
      setAddingNewAddress(false)
      setSaveNewText('')
      setSaveNewNearestBusStop('')
      setSaveNewLandmark('')
      setSaveNewTownship('')
      setSaveNewLabel('အိမ်')
      setSaveNewDefault(false)
      setSaveAddressConfirmCheck(true)
    } catch (err) {
      setAddressSaveError(err instanceof Error ? err.message : 'လိပ်စာ သိမ်းမရပါ')
    } finally {
      setAddressSaving(false)
    }
  }

  function resetPhoneSearchMode() {
    setPhone('')
    setLookupDone(false)
    setCustomer(null)
    setShowCreateForm(false)
    setCustomerHasActivePackages(false)
    setCreateCustomerError(null)
    setNewCustomerName('')
    setNewCustomerTownship('')
    setNewCustomerAddress('')
    setNewCustomerNearestBusStop('')
    setNewCustomerLandmark('')
    setNewCustomerBranch('yangon')
    setNewCustomerAddrLabel('အိမ်')
    setNewCustomerAddrIsDefault(false)
    setNewCustomerSaveAddressBook(true)
    setSelectedCatalog(null)
    setSavedAddresses([])
    setSelectedAddressId(null)
    setAddingNewAddress(false)
    setSaveNewTownship('')
    setSaveNewText('')
    setSaveNewNearestBusStop('')
    setSaveNewLandmark('')
    setSaveNewLabel('အိမ်')
    setSaveNewDefault(false)
    setSaveAddressConfirmCheck(true)
    setAddressSaveError(null)
  }

  function toggleWorker(id: string) {
    setSelectedWorkerIds((prev) => {
      if (prev.includes(id)) return prev.filter((w) => w !== id)
      if (prev.length >= 3) return prev // max 3
      return [...prev, id]
    })
  }

  function handleConfirm() {
    if (!customer || !selectedCatalog) return
    const serviceId = findServiceId(selectedCatalog.service_type, services)
    if (!serviceId) {
      setSubmitError('Service ID မတွေ့ပါ — service table စစ်ပါ')
      return
    }
    setSubmitError(null)

    // Detect same-type renew by comparing service_type from catalog
    const oldCatalogItem = renewFromPackage ? getPackageByName(renewFromPackage.package_name) : null
    const isSameType = !!oldCatalogItem && oldCatalogItem.service_type === selectedCatalog.service_type

    startTransition(async () => {
      try {
        if (renewFromPackage && isSameType) {
          // PATH 1 — Same type: extend remaining sessions + expiry on existing package
          // total_sessions stays unchanged so display name ("x 10") does not change
          const currentExpiry = new Date(renewFromPackage.expiry_date + 'T00:00:00')
          currentExpiry.setMonth(currentExpiry.getMonth() + selectedCatalog.validity_months)
          const newExpiryDate = currentExpiry.toISOString().split('T')[0]
          await renewSameTypePackageAction({
            packageId: renewFromPackage.id,
            newRemainingSessions: renewFromPackage.remaining_sessions + selectedCatalog.sessions,
            newExpiryDate,
          })
        } else if (renewFromPackage && !isSameType) {
          // PATH 2 — Different type: expire old, create new
          await expirePackageAction(renewFromPackage.id)
          await createPackageAction({
            customerId: customer.id,
            packageName: selectedCatalog.package_name,
            serviceId,
            totalSessions: selectedCatalog.sessions,
            pricePaid: selectedCatalog.price,
            perVisitPrice: selectedCatalog.per_visit,
            validityMonths: selectedCatalog.validity_months,
            expiryDate: calcExpiryDate(selectedCatalog.validity_months),
            workerIds: selectedWorkerIds,
          })
        } else {
          // PATH 3 — New package (no renewFromPackage): existing insert unchanged
          await createPackageAction({
            customerId: customer.id,
            packageName: selectedCatalog.package_name,
            serviceId,
            totalSessions: selectedCatalog.sessions,
            pricePaid: selectedCatalog.price,
            perVisitPrice: selectedCatalog.per_visit,
            validityMonths: selectedCatalog.validity_months,
            expiryDate: calcExpiryDate(selectedCatalog.validity_months),
            workerIds: selectedWorkerIds,
          })
        }
        onCreated()
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Package မဖန်တီးနိုင်ပါ')
      }
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm overflow-y-auto"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex min-h-full items-start justify-center px-4 py-8">
        <div
          className="relative bg-white rounded-xl shadow-2xl w-full max-w-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-xl">
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                {isRenew ? 'Package သက်တမ်းတိုး' : 'Package ဝယ်မည်'}
              </h2>
              {!isRenew && <p className="text-xs text-gray-400 mt-0.5">Step {step} / 2</p>}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Body */}
          <div className="px-6 py-6 space-y-6">

          {/* ═══ 1-STEP RENEW LAYOUT ═══ */}
          {isRenew && (
            <div className="space-y-5">

              {/* A: Customer info — read only */}
              <div className="bg-gray-50 rounded-lg px-4 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#e8f5ee] text-[#29b672] font-bold text-sm flex items-center justify-center shrink-0">
                  {initialCustomer?.name?.[0]?.toUpperCase() ?? '?'}
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{initialCustomer?.name}</p>
                  <p className="text-xs text-gray-500">{initialCustomer?.phone}</p>
                </div>
              </div>

              {/* B: Address — collapsible */}
              <div className="border border-zinc-200 rounded-lg overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 flex-1 mr-3">
                    {selectedAddress ? (
                      <p className="text-sm text-gray-700 truncate">
                        <span className="font-medium">{selectedAddress.label || 'အိမ်'}</span>
                        {' — '}{selectedAddress.address}
                        {selectedAddress.township ? `, ${selectedAddress.township}` : ''}
                      </p>
                    ) : (
                      <p className="text-sm text-gray-400">လိပ်စာ မရှိသေးပါ</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="text-sm text-blue-600 hover:underline shrink-0"
                    onClick={() => setAddressExpanded(!addressExpanded)}
                  >
                    {addressExpanded ? 'ပိတ်မည်' : selectedAddress ? 'ပြင်မည်' : 'ထည့်မည်'}
                  </button>
                </div>
                {addressExpanded && (
                  <div className="border-t border-zinc-200 px-4 py-4 space-y-3">
                    <p className="text-sm font-medium text-zinc-600">သိမ်းထားပြီး လိပ်စာများ</p>
                    {savedAddresses.length > 0 && !addingNewAddress ? (
                      <div>
                        {savedAddresses.map((addr) => (
                          <div
                            key={addr.id}
                            onClick={() => setSelectedAddressId(addr.id)}
                            className={`border rounded-lg p-3 mb-2 cursor-pointer ${
                              selectedAddressId === addr.id
                                ? 'border-blue-500 bg-blue-50'
                                : 'border-zinc-200 hover:border-zinc-300'
                            }`}
                          >
                            <div className="flex justify-between items-start">
                              <div>
                                <div className="flex gap-1 mb-1">
                                  <span className="bg-zinc-100 text-zinc-600 text-xs px-2 py-0.5 rounded">
                                    {addr.label || 'အိမ်'}
                                  </span>
                                  {addr.is_default && (
                                    <span className="bg-green-100 text-green-700 text-xs px-2 py-0.5 rounded">
                                      Default
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm text-gray-800">{addr.address}</p>
                                <p className="text-xs text-zinc-500">{addr.township}</p>
                                {addr.contact_name && (
                                  <p className="text-xs text-zinc-400">
                                    ဆက်သွယ်ရန်: {addr.contact_name} {addr.contact_phone}
                                  </p>
                                )}
                              </div>
                              <span className={`text-xs flex-shrink-0 ${selectedAddressId === addr.id ? 'text-blue-600' : 'text-zinc-400'}`}>
                                {selectedAddressId === addr.id ? 'ရွေးပြီး ✓' : 'ရွေးမည်'}
                              </span>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => { setAddingNewAddress(true); setSaveNewTownship(''); setSaveNewText(''); setSaveNewNearestBusStop(''); setSaveNewLandmark(''); setAddressSaveError(null) }}
                          className="text-sm text-blue-600 hover:underline mt-1"
                        >
                          ＋ လိပ်စာ အသစ်ထည့်မည်
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {savedAddresses.length > 0 && addingNewAddress && (
                          <button
                            type="button"
                            onClick={() => { setAddingNewAddress(false); const prev = savedAddresses.find((a) => a.id === selectedAddressId) ?? savedAddresses.find((a) => a.is_default) ?? savedAddresses[0]; if (prev) setSelectedAddressId(prev.id) }}
                            className="text-sm text-blue-600 hover:underline"
                          >
                            ← သိမ်းထားပြီး လိပ်စာများ ပြန်ကြည့်မည်
                          </button>
                        )}
                        <div>
                          <label className="block text-sm text-zinc-600 mb-1">မြို့နယ်</label>
                          <select
                            value={saveNewTownship}
                            onChange={(e) => { setSaveNewTownship(e.target.value); setAddressSaveError(null) }}
                            className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                          >
                            <option value="">-- ရွေးပါ --</option>
                            {TOWNSHIPS[customerBranchKey()].map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm text-zinc-600 mb-1">လိပ်စာ</label>
                          <textarea
                            value={saveNewText}
                            onChange={(e) => { setSaveNewText(e.target.value); setAddressSaveError(null) }}
                            placeholder="အိမ်အမှတ်၊ လမ်းအမည် / လမ်းဆုံ"
                            rows={3}
                            className="w-full border border-zinc-300 rounded-lg p-2 text-sm min-h-[72px] focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-sm text-zinc-600 mb-1">အနီးစပ်ဆုံး ကားမှတ်တိုင်</label>
                            <input type="text" value={saveNewNearestBusStop} onChange={(e) => setSaveNewNearestBusStop(e.target.value)} placeholder="ဥပမာ — Hlaing Bus Stop" className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none" />
                          </div>
                          <div>
                            <label className="block text-sm text-zinc-600 mb-1">အထင်အရှား အဆောက်အဦ</label>
                            <input type="text" value={saveNewLandmark} onChange={(e) => setSaveNewLandmark(e.target.value)} placeholder="ဥပမာ — City Mart နား" className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none" />
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
                          <input type="checkbox" checked={saveAddressConfirmCheck} onChange={(e) => setSaveAddressConfirmCheck(e.target.checked)} className="w-4 h-4 rounded border-zinc-300" />
                          ဒီလိပ်စာကို သိမ်းထားမည်
                        </label>
                        <div>
                          <label className="block text-xs text-zinc-500 mb-1">Label</label>
                          <input type="text" value={saveNewLabel} onChange={(e) => setSaveNewLabel(e.target.value)} placeholder="အိမ်၊ ရုံး" className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none" />
                        </div>
                        <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
                          <input type="checkbox" checked={saveNewDefault} onChange={(e) => setSaveNewDefault(e.target.checked)} className="w-4 h-4 rounded border-zinc-300" />
                          Default အဖြစ် သတ်မှတ်
                        </label>
                        <button
                          type="button"
                          disabled={addressSaving || !saveAddressConfirmCheck || !saveNewTownship || !saveNewText.trim()}
                          onClick={handleSavePackageCustomerAddress}
                          className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {addressSaving ? 'သိမ်းနေသည်…' : 'လိပ်စာ သိမ်းမည်'}
                        </button>
                        {addressSaveError && <p className="text-xs text-red-600">{addressSaveError}</p>}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* C: Package catalog */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">Package ရွေးပါ</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PACKAGE_CATALOG.map((pkg) => {
                    const isSelected = selectedCatalog?.id === pkg.id
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => setSelectedCatalog(pkg)}
                        className={`text-left p-4 rounded-xl border-2 transition-colors ${isSelected ? 'border-violet-500 bg-violet-50' : 'border-gray-200 hover:border-gray-300 bg-white'}`}
                      >
                        <div className={`text-sm font-semibold ${isSelected ? 'text-violet-800' : 'text-gray-800'}`}>{pkg.package_name}</div>
                        <div className="mt-1.5 space-y-0.5">
                          <div className={`text-xs ${isSelected ? 'text-violet-700' : 'text-gray-500'}`}>{pkg.sessions} sessions · {pkg.validity_months} months</div>
                          <div className={`text-xs font-medium ${isSelected ? 'text-violet-700' : 'text-gray-600'}`}>{fmt(pkg.price)} ကျပ် · {fmt(pkg.per_visit)}/session</div>
                          <div className="text-[11px] text-green-600 font-medium">{pkg.savings_percent}% discount</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* D: Workers */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Dedicated Workers <span className="text-gray-400 font-normal">(optional, max 3)</span>
                </label>
                {loadingStep2 ? (
                  <p className="text-sm text-gray-400 py-4">Loading workers…</p>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                    {workers.map((w) => {
                      const checked = selectedWorkerIds.includes(w.id)
                      const disabled = !checked && selectedWorkerIds.length >= 3
                      return (
                        <label
                          key={w.id}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${checked ? 'border-blue-400 bg-blue-50' : disabled ? 'border-gray-200 opacity-40 cursor-not-allowed' : 'border-gray-200 hover:border-gray-300'}`}
                        >
                          <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleWorker(w.id)} className="w-3.5 h-3.5 accent-blue-600 flex-shrink-0" />
                          <span className="text-sm text-gray-800 truncate">{w.name}</span>
                          <span className={`ml-auto flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium ${w.tier === 'vip' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-500'}`}>
                            {w.tier === 'vip' ? 'VIP' : 'Std'}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* E: Summary */}
              {selectedCatalog && (
                <div className="bg-gray-50 rounded-xl px-4 py-4 space-y-2 text-sm">
                  <p className="font-semibold text-gray-700 mb-3">Confirm</p>
                  <div className="flex justify-between text-gray-600">
                    <span>Customer</span>
                    <span className="font-medium text-gray-900">{initialCustomer?.name}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Package</span>
                    <span className="font-medium text-gray-900">{selectedCatalog.package_name}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Sessions</span>
                    <span className="font-medium text-gray-900">{selectedCatalog.sessions}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Per session</span>
                    <span className="font-medium text-gray-900">{fmt(selectedCatalog.per_visit)} ကျပ်</span>
                  </div>
                  <div className="border-t border-gray-200 pt-2 flex justify-between">
                    <span className="font-semibold text-gray-700">Total</span>
                    <span className="font-bold text-gray-900">{fmt(selectedCatalog.price)} ကျပ်</span>
                  </div>
                  <div className="flex justify-between text-gray-500 text-xs pt-1">
                    <span>Expiry</span>
                    <span>{new Date(calcExpiryDate(selectedCatalog.validity_months) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </div>
                  {selectedWorkerIds.length > 0 && (
                    <div className="flex justify-between text-gray-500 text-xs">
                      <span>Workers</span>
                      <span>{workers.filter((w) => selectedWorkerIds.includes(w.id)).map((w) => w.name).join(', ')}</span>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{submitError}</p>
              )}

              <button
                type="button"
                disabled={!selectedCatalog || isPending || loadingStep2}
                onClick={handleConfirm}
                className="w-full py-3 bg-[#29b672] hover:bg-[#24a062] text-white font-semibold rounded-lg
                  disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {isPending ? 'Creating…' : 'Renew Package'}
              </button>
            </div>
          )}

          {/* ═══ EXISTING 2-STEP FLOW (unchanged) ═══ */}
          {!isRenew && (
            <>

            {/* ─ STEP 1 ─ */}
            {step === 1 && (
              <>
                {/* Phone lookup */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Customer ဖုန်းနံပါတ်
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(sanitizePhone(e.target.value).slice(0, 15))
                        setLookupDone(false)
                        setCustomer(null)
                        setShowCreateForm(false)
                        setCustomerHasActivePackages(false)
                        setCreateCustomerError(null)
                        setSavedAddresses([])
                        setSelectedAddressId(null)
                        setAddingNewAddress(false)
                        setAddressSaveError(null)
                      }}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && canTriggerPackagePhoneSearch(phone) && lookupPhone()
                      }
                      placeholder="09xxxxxxxxx"
                      className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg
                        focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={lookupPhone}
                      disabled={looking || !canTriggerPackagePhoneSearch(phone)}
                      className="px-4 py-2 text-sm bg-gray-900 text-white rounded-lg hover:bg-gray-700
                        disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {looking ? 'Searching…' : 'Search'}
                    </button>
                  </div>

                  <p className="mt-1.5 text-xs text-gray-500">
                    09 နှင့် ဂဏန်း ၉ လုံးအထက် ရှာလို့ရပါသည် (မြန်မာဂဏန်းလည်း ပြောင်းပေးပါသည်)
                  </p>

                  {/* Customer result */}
                  {lookupDone && (
                    <div className="mt-2 space-y-2">
                      {customer && (
                        <>
                          <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-lg text-sm">
                            <svg className="w-4 h-4 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            <span className="font-medium text-green-800">{customer.name}</span>
                            <span className="text-green-600">{customer.phone}</span>
                          </div>
                          {customerHasActivePackages && (
                            <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900">
                              ဒီ customer မှာ active package ရှိပြီးသား (package အသစ် ထပ်ဝယ်လို့ရပါတယ်)
                            </div>
                          )}
                        </>
                      )}
                      {showCreateForm && !customer && (
                        <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-4 space-y-3">
                          <p className="text-sm text-violet-900 font-medium">Customer မတွေ့ပါ — အချက်အလက် ဖြည့်ပြီး သိမ်းပါ</p>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">
                              အမည် <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={newCustomerName}
                              onChange={(e) => setNewCustomerName(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                              placeholder="အမည်"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">ဖုန်းနံပါတ်</label>
                            <input
                              type="tel"
                              inputMode="numeric"
                              value={phone}
                              readOnly
                              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-gray-100 text-gray-700"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Branch</label>
                            <select
                              value={newCustomerBranch}
                              onChange={(e) => {
                                setNewCustomerBranch(e.target.value as 'yangon' | 'mandalay')
                                setNewCustomerTownship('')
                              }}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                            >
                              <option value="yangon">Yangon</option>
                              <option value="mandalay">Mandalay</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">
                              မြို့နယ် <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={newCustomerTownship}
                              onChange={(e) => setNewCustomerTownship(e.target.value)}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                            >
                              <option value="">-- ရွေးပါ --</option>
                              {TOWNSHIPS[newCustomerBranch].map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">လိပ်စာ (optional)</label>
                            <textarea
                              value={newCustomerAddress}
                              onChange={(e) => setNewCustomerAddress(e.target.value)}
                              placeholder="အိမ်အမှတ်၊ လမ်းအမည်"
                              rows={2}
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">အနီးစပ်ဆုံး ကားမှတ်တိုင်</label>
                              <input
                                type="text"
                                value={newCustomerNearestBusStop}
                                onChange={(e) => setNewCustomerNearestBusStop(e.target.value)}
                                placeholder="ဥပမာ — Hlaing Bus Stop"
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">အထင်အရှား အဆောက်အဦ</label>
                              <input
                                type="text"
                                value={newCustomerLandmark}
                                onChange={(e) => setNewCustomerLandmark(e.target.value)}
                                placeholder="ဥပမာ — City Mart နား"
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Label</label>
                            <input
                              type="text"
                              value={newCustomerAddrLabel}
                              onChange={(e) => setNewCustomerAddrLabel(e.target.value)}
                              placeholder="အိမ်၊ ရုံး"
                              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                            />
                          </div>
                          <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newCustomerSaveAddressBook}
                              onChange={(e) => setNewCustomerSaveAddressBook(e.target.checked)}
                              className="w-3.5 h-3.5 rounded border-gray-300"
                            />
                            ဒီလိပ်စာကို သိမ်းထားမည်
                          </label>
                          <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newCustomerAddrIsDefault}
                              onChange={(e) => setNewCustomerAddrIsDefault(e.target.checked)}
                              className="w-3.5 h-3.5 rounded border-gray-300"
                            />
                            Default လိပ်စာ အဖြစ် သတ်မှတ်
                          </label>
                          {createCustomerError && (
                            <p className="text-xs text-red-600">{createCustomerError}</p>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              disabled={creatingCustomer}
                              onClick={submitNewCustomer}
                              className="px-4 py-2 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700
                                disabled:opacity-50 transition-colors"
                            >
                              {creatingCustomer ? 'သိမ်းနေသည်…' : 'သိမ်းပြီး ဆက်မည်'}
                            </button>
                            <button
                              type="button"
                              disabled={creatingCustomer}
                              onClick={resetPhoneSearchMode}
                              className="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                              ဖုန်း ပြန်ရှာမည်
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Addresses + package catalog — only after customer resolved */}
                {customer && !showCreateForm && (
                  <div className="space-y-6">
                    <div>
                      <p className="text-sm font-medium text-zinc-600 mb-2">သိမ်းထားပြီး လိပ်စာများ</p>
                      {savedAddresses.length > 0 && !addingNewAddress ? (
                        <div>
                          {savedAddresses.map((addr) => (
                            <div
                              key={addr.id}
                              onClick={() => setSelectedAddressId(addr.id)}
                              className={`border rounded-lg p-3 mb-2 cursor-pointer ${
                                selectedAddressId === addr.id
                                  ? 'border-blue-500 bg-blue-50'
                                  : 'border-zinc-200 hover:border-zinc-300'
                              }`}
                            >
                              <div className="flex justify-between items-start">
                                <div>
                                  <div className="flex gap-1 mb-1">
                                    <span className="bg-zinc-100 text-zinc-600 text-xs px-2 py-0.5 rounded">
                                      {addr.label || 'အိမ်'}
                                    </span>
                                    {addr.is_default && (
                                      <span className="bg-green-100 text-green-700 text-xs px-2 py-0.5 rounded">
                                        Default
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-sm text-gray-800">{addr.address}</p>
                                  <p className="text-xs text-zinc-500">{addr.township}</p>
                                  {addr.contact_name && (
                                    <p className="text-xs text-zinc-400">
                                      ဆက်သွယ်ရန်: {addr.contact_name} {addr.contact_phone}
                                    </p>
                                  )}
                                </div>
                                <span
                                  className={`text-xs flex-shrink-0 ${
                                    selectedAddressId === addr.id ? 'text-blue-600' : 'text-zinc-400'
                                  }`}
                                >
                                  {selectedAddressId === addr.id ? 'ရွေးပြီး ✓' : 'ရွေးမည်'}
                                </span>
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setAddingNewAddress(true)
                              setSaveNewTownship('')
                              setSaveNewText('')
                              setSaveNewNearestBusStop('')
                              setSaveNewLandmark('')
                              setAddressSaveError(null)
                            }}
                            className="text-sm text-blue-600 hover:underline mt-1"
                          >
                            ＋ လိပ်စာ အသစ်ထည့်မည်
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {savedAddresses.length > 0 && addingNewAddress && (
                            <button
                              type="button"
                              onClick={() => {
                                setAddingNewAddress(false)
                                const prev =
                                  savedAddresses.find((a) => a.id === selectedAddressId) ??
                                  savedAddresses.find((a) => a.is_default) ??
                                  savedAddresses[0]
                                if (prev) setSelectedAddressId(prev.id)
                              }}
                              className="text-sm text-blue-600 hover:underline"
                            >
                              ← သိမ်းထားပြီး လိပ်စာများ ပြန်ကြည့်မည်
                            </button>
                          )}
                          <div>
                            <label className="block text-sm text-zinc-600 mb-1">မြို့နယ်</label>
                            <select
                              value={saveNewTownship}
                              onChange={(e) => {
                                setSaveNewTownship(e.target.value)
                                setAddressSaveError(null)
                              }}
                              className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                            >
                              <option value="">-- ရွေးပါ --</option>
                              {TOWNSHIPS[customerBranchKey()].map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm text-zinc-600 mb-1">လိပ်စာ</label>
                            <textarea
                              value={saveNewText}
                              onChange={(e) => {
                                setSaveNewText(e.target.value)
                                setAddressSaveError(null)
                              }}
                              placeholder="အိမ်အမှတ်၊ လမ်းအမည် / လမ်းဆုံ"
                              rows={3}
                              className="w-full border border-zinc-300 rounded-lg p-2 text-sm min-h-[72px] focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm text-zinc-600 mb-1">အနီးစပ်ဆုံး ကားမှတ်တိုင်</label>
                              <input
                                type="text"
                                value={saveNewNearestBusStop}
                                onChange={(e) => setSaveNewNearestBusStop(e.target.value)}
                                placeholder="ဥပမာ — Hlaing Bus Stop"
                                className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-sm text-zinc-600 mb-1">အထင်အရှား အဆောက်အဦ</label>
                              <input
                                type="text"
                                value={saveNewLandmark}
                                onChange={(e) => setSaveNewLandmark(e.target.value)}
                                placeholder="ဥပမာ — City Mart နား"
                                className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                          </div>
                          <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveAddressConfirmCheck}
                              onChange={(e) => setSaveAddressConfirmCheck(e.target.checked)}
                              className="w-4 h-4 rounded border-zinc-300"
                            />
                            ဒီလိပ်စာကို သိမ်းထားမည်
                          </label>
                          <div>
                            <label className="block text-xs text-zinc-500 mb-1">Label</label>
                            <input
                              type="text"
                              value={saveNewLabel}
                              onChange={(e) => setSaveNewLabel(e.target.value)}
                              placeholder="အိမ်၊ ရုံး"
                              className="w-full border border-zinc-300 rounded-lg p-2 text-sm focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveNewDefault}
                              onChange={(e) => setSaveNewDefault(e.target.checked)}
                              className="w-4 h-4 rounded border-zinc-300"
                            />
                            Default အဖြစ် သတ်မှတ်
                          </label>
                          <button
                            type="button"
                            disabled={
                              addressSaving ||
                              !saveAddressConfirmCheck ||
                              !saveNewTownship ||
                              !saveNewText.trim()
                            }
                            onClick={handleSavePackageCustomerAddress}
                            className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700
                              disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {addressSaving ? 'သိမ်းနေသည်…' : 'လိပ်စာ သိမ်းမည်'}
                          </button>
                          {addressSaveError && (
                            <p className="text-xs text-red-600">{addressSaveError}</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-3">
                        Package ရွေးပါ
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {PACKAGE_CATALOG.map((pkg) => {
                          const isSelected = selectedCatalog?.id === pkg.id
                          return (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => setSelectedCatalog(pkg)}
                              className={`text-left p-4 rounded-xl border-2 transition-colors ${
                                isSelected
                                  ? 'border-violet-500 bg-violet-50'
                                  : 'border-gray-200 hover:border-gray-300 bg-white'
                              }`}
                            >
                              <div
                                className={`text-sm font-semibold ${isSelected ? 'text-violet-800' : 'text-gray-800'}`}
                              >
                                {pkg.package_name}
                              </div>
                              <div className="mt-1.5 space-y-0.5">
                                <div className={`text-xs ${isSelected ? 'text-violet-700' : 'text-gray-500'}`}>
                                  {pkg.sessions} sessions · {pkg.validity_months} months
                                </div>
                                <div
                                  className={`text-xs font-medium ${isSelected ? 'text-violet-700' : 'text-gray-600'}`}
                                >
                                  {fmt(pkg.price)} ကျပ် · {fmt(pkg.per_visit)}/session
                                </div>
                                <div className="text-[11px] text-green-600 font-medium">
                                  {pkg.savings_percent}% discount
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Next button */}
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={!customer || !selectedCatalog}
                    onClick={() => setStep(2)}
                    className="px-5 py-2 text-sm bg-blue-600 text-white font-semibold rounded-lg
                      hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next →
                  </button>
                </div>
              </>
            )}

            {/* ─ STEP 2 ─ */}
            {step === 2 && (
              <>
                {/* Workers */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Dedicated Workers{' '}
                    <span className="text-gray-400 font-normal">(optional, max 3)</span>
                  </label>
                  {loadingStep2 ? (
                    <p className="text-sm text-gray-400 py-4">Loading workers…</p>
                  ) : (
                    <div className="mt-2 grid grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                      {workers.map((w) => {
                        const checked = selectedWorkerIds.includes(w.id)
                        const disabled = !checked && selectedWorkerIds.length >= 3
                        return (
                          <label
                            key={w.id}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                              checked
                                ? 'border-blue-400 bg-blue-50'
                                : disabled
                                ? 'border-gray-200 opacity-40 cursor-not-allowed'
                                : 'border-gray-200 hover:border-gray-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleWorker(w.id)}
                              className="w-3.5 h-3.5 accent-blue-600 flex-shrink-0"
                            />
                            <span className="text-sm text-gray-800 truncate">{w.name}</span>
                            <span
                              className={`ml-auto flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium ${
                                w.tier === 'vip'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-zinc-100 text-zinc-500'
                              }`}
                            >
                              {w.tier === 'vip' ? 'VIP' : 'Std'}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Summary */}
                {selectedCatalog && customer && (
                  <div className="bg-gray-50 rounded-xl px-4 py-4 space-y-2 text-sm">
                    <p className="font-semibold text-gray-700 mb-3">Confirm</p>
                    <div className="flex justify-between text-gray-600">
                      <span>Customer</span>
                      <span className="font-medium text-gray-900">{customer.name}</span>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>Package</span>
                      <span className="font-medium text-gray-900">{selectedCatalog.package_name}</span>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>Sessions</span>
                      <span className="font-medium text-gray-900">{selectedCatalog.sessions}</span>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>Per session</span>
                      <span className="font-medium text-gray-900">{fmt(selectedCatalog.per_visit)} ကျပ်</span>
                    </div>
                    <div className="border-t border-gray-200 pt-2 flex justify-between">
                      <span className="font-semibold text-gray-700">Total</span>
                      <span className="font-bold text-gray-900">{fmt(selectedCatalog.price)} ကျပ်</span>
                    </div>
                    <div className="flex justify-between text-gray-500 text-xs pt-1">
                      <span>Expiry</span>
                      <span>
                        {new Date(calcExpiryDate(selectedCatalog.validity_months) + 'T00:00:00')
                          .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    {selectedWorkerIds.length > 0 && (
                      <div className="flex justify-between text-gray-500 text-xs">
                        <span>Workers</span>
                        <span>
                          {workers
                            .filter((w) => selectedWorkerIds.includes(w.id))
                            .map((w) => w.name)
                            .join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {submitError && (
                  <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {submitError}
                  </p>
                )}

                {/* Actions */}
                <div className="flex gap-3 justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    disabled={isPending || loadingStep2}
                    onClick={handleConfirm}
                    className="px-5 py-2 text-sm bg-blue-600 text-white font-semibold rounded-lg
                      hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {isPending ? 'Creating…' : 'Package ဆောက်မည်'}
                  </button>
                </div>
              </>
            )}
            </>
          )}

          </div>
        </div>
      </div>
    </div>
  )
}
