'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { formatMMK, formatDate, tierLabel } from '@/lib/admin-formatters'
import { useToast } from '@/app/admin/components/ToastProvider'
import {
  getPricingServicesAction,
  getPricingAddonsAction,
  getPricingAuditLogAction,
  getPricingSettingsAction,
  type AdminPricingSettingRow,
  type AdminPricingServiceRow,
  type AdminPricingAddonRow,
  type PricingAuditLogRow,
} from '../actions'
import EditPriceModal, { type EditPriceEntity } from './EditPriceModal'

export default function AdminPricingPage() {
  const { showToast } = useToast()
  const [services, setServices] = useState<AdminPricingServiceRow[]>([])
  const [settings, setSettings] = useState<AdminPricingSettingRow[]>([])
  const [addons, setAddons] = useState<AdminPricingAddonRow[]>([])
  const [auditLog, setAuditLog] = useState<PricingAuditLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [editEntity, setEditEntity] = useState<EditPriceEntity | null>(null)

  const loadData = useCallback(async () => {
    setLoadError('')
    try {
      const [svc, add, log, fees] = await Promise.all([
        getPricingServicesAction(),
        getPricingAddonsAction(),
        getPricingAuditLogAction(),
        getPricingSettingsAction(),
      ])
      setSettings(fees)
      setServices(svc)
      setAddons(add)
      setAuditLog(log)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ဒေတာ မဖတ်နိုင်ပါ'
      setLoadError(msg)
      showToast(msg, 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function openServicePriceModal(row: AdminPricingServiceRow) {
    setEditEntity({
      id: row.id,
      name: row.name,
      currentPrice: row.base_price,
      type: 'service',
    })
  }

  function openAddonPriceModal(row: AdminPricingAddonRow) {
    setEditEntity({
      id: row.id,
      name: row.name,
      currentPrice: row.price,
      type: 'addon',
    })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={24} className="animate-spin text-zinc-300" />
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <Link
        href="/admin"
        className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-800 transition-colors"
      >
        <ArrowLeft size={14} />
        Dashboard သို့
      </Link>

      <div>
        <h1 className="text-xl font-bold text-zinc-800 font-mono tracking-tight">စျေးနှုန်း စီမံခန့်ခွဲမှု</h1>
        <p className="text-xs text-zinc-400 mt-1">ဝန်ဆောင်မှု နှင့် add-on စျေးများ — စျေးပြောင်းရင် အကြောင်းပြချက် မှတ်တမ်းတင်ပါ</p>
      </div>

      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {/* Services */}
      <section className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide px-5 py-4 border-b border-zinc-100">
          Services
        </h2>
        {services.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-500">မစျေးသတ်မှတ်ရသေးပါ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-zinc-100 text-left text-xs text-zinc-400 uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">အမည်</th>
                  <th className="px-5 py-3 font-medium">ကြာချိန်</th>
                  <th className="px-5 py-3 font-medium">အဆင့်</th>
                  <th className="px-5 py-3 font-medium">အခြေခံစျေး</th>
                  <th className="px-5 py-3 font-medium">Weekend price</th>
                  <th className="px-5 py-3 font-medium">အခြေအနေ</th>
                </tr>
              </thead>
              <tbody>
                {services.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-zinc-50 last:border-0 hover:bg-zinc-50/80 transition-colors"
                  >
                    <td className="px-5 py-3 text-zinc-800 font-medium">{row.name}</td>
                    <td className="px-5 py-3 text-zinc-600 tabular-nums">
                      {Number(row.duration_hours)} နာရီ
                    </td>
                    <td className="px-5 py-3 text-zinc-600">{tierLabel(row.tier)}</td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => openServicePriceModal(row)}
                        className="text-left font-medium text-zinc-900 tabular-nums cursor-pointer rounded-md px-1 -mx-1 py-0.5 hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-200"
                      >
                        {formatMMK(row.base_price)}
                      </button>
                    </td>
                    <td className="px-5 py-3"><button type="button" className="hover:underline" onClick={() => setEditEntity({id: row.id, name: `${row.name} — Weekend`, currentPrice: row.weekend_price, type: 'service_weekend'})}>{row.weekend_price == null ? '—' : formatMMK(row.weekend_price)}</button></td>
                    <td className="px-5 py-3">
                      {row.is_active ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-100">
                          လက်ရှိ
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 text-zinc-500 border border-zinc-200">
                          ပိတ်
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <h2 className="px-5 py-4 font-semibold">Surcharges &amp; Fees</h2>
        {settings.map(row => <div key={row.key} className="px-5 py-3 border-t flex justify-between gap-4">
          <div><div>{row.label}</div><div className="text-xs text-zinc-500">{row.description}</div></div>
          <button type="button" className="hover:underline" onClick={() => setEditEntity({ id: row.key, name: row.label, currentPrice: row.value_bool == null ? row.value_int : Number(row.value_bool), isBoolean: row.value_bool != null, type: 'setting' })}>
            {row.value_bool != null ? (row.value_bool ? 'On' : 'Off') : row.value_int == null ? '—' : formatMMK(row.value_int)}
          </button>
        </div>)}
      </section>

      {/* Addons */}
      <section className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide px-5 py-4 border-b border-zinc-100">
          Add-ons
        </h2>
        {addons.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-500">မစျေးသတ်မှတ်ရသေးပါ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-zinc-100 text-left text-xs text-zinc-400 uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">အမည်</th>
                  <th className="px-5 py-3 font-medium">စျေး</th>
                  <th className="px-5 py-3 font-medium">အခြေအနေ</th>
                </tr>
              </thead>
              <tbody>
                {addons.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-zinc-50 last:border-0 hover:bg-zinc-50/80 transition-colors"
                  >
                    <td className="px-5 py-3 text-zinc-800 font-medium">{row.name}</td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => openAddonPriceModal(row)}
                        className="text-left font-medium text-zinc-900 tabular-nums cursor-pointer rounded-md px-1 -mx-1 py-0.5 hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-200"
                      >
                        {formatMMK(row.price)}
                      </button>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-100">
                        လက်ရှိ
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Audit log */}
      <section className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <h2 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide px-5 py-4 border-b border-zinc-100">
          မကြာသေးမီ စျေးပြောင်းမှတ်တမ်း
        </h2>
        {auditLog.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-zinc-500">မစျေးသတ်မှတ်ရသေးပါ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-zinc-100 text-left text-xs text-zinc-400 uppercase tracking-wide">
                  <th className="px-5 py-3 font-medium">Entity</th>
                  <th className="px-5 py-3 font-medium">စျေးပြောင်းမှု</th>
                  <th className="px-5 py-3 font-medium">အကြောင်းပြချက်</th>
                  <th className="px-5 py-3 font-medium">ရက်စွဲ</th>
                </tr>
              </thead>
              <tbody>
                {auditLog.map((row, idx) => (
                  <tr
                    key={`${row.changed_at}-${idx}`}
                    className="border-b border-zinc-50 last:border-0 hover:bg-zinc-50/50"
                  >
                    <td className="px-5 py-3 text-zinc-800">
                      <span className="block font-medium">{row.entity_name}</span>
                      <span className="text-xs text-zinc-400 capitalize">{row.entity_type}</span>
                    </td>
                    <td className="px-5 py-3 text-zinc-700 tabular-nums whitespace-nowrap">
                      {row.old_price != null ? (
                        <>
                          {row.entity_name.includes('stack_weekend_fee_on_weekend_price') ? (row.old_price ? 'On' : 'Off') : formatMMK(row.old_price)}
                          <span className="text-zinc-400 mx-1">→</span>
                          {row.new_price == null ? '—' : row.entity_name.includes('stack_weekend_fee_on_weekend_price') ? (row.new_price ? 'On' : 'Off') : formatMMK(row.new_price)}
                        </>
                      ) : (
                        <>—<span className="text-zinc-400 mx-1">→</span>{row.new_price == null ? '—' : row.entity_name.includes('stack_weekend_fee_on_weekend_price') ? (row.new_price ? 'On' : 'Off') : formatMMK(row.new_price)}</>
                      )}
                    </td>
                    <td className="px-5 py-3 text-zinc-600 max-w-xs">
                      <span className="line-clamp-2" title={row.reason ?? ''}>
                        {row.reason ?? '—'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-zinc-500 whitespace-nowrap text-xs">
                      {row.changed_at ? formatDate(row.changed_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <EditPriceModal
        isOpen={!!editEntity}
        entity={editEntity}
        onClose={() => setEditEntity(null)}
        onSuccess={() => void loadData()}
      />
    </div>
  )
}
