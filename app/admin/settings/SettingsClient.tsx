'use client'

import { useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/app/admin/components/ToastProvider'
import { paymentInfoLinesFromSettings } from '@/lib/payment-settings-format'
import type { PaymentSetting, PaymentSettingsInput } from '@/lib/payment-settings'
import { savePaymentSettingsAction } from './actions'

const labels: Record<PaymentSetting['method'], string> = {
  MMQR: 'MMQR',
  KBZ: 'KBZ Bank',
  CB: 'CB Bank',
  AYA: 'AYA Bank',
}

const accountHints: Record<PaymentSetting['method'], string> = {
  MMQR: 'Display name only',
  KBZ: '10–20 digits',
  CB: '10–20 digits',
  AYA: '10–15 digits',
}

export default function SettingsClient({ initialSettings }: { initialSettings: PaymentSetting[] }) {
  const router = useRouter()
  const { showToast } = useToast()
  const [settings, setSettings] = useState<PaymentSettingsInput[]>(() =>
    initialSettings.map((row) => ({
      method: row.method,
      displayName: row.displayName,
      accountNumber: row.accountNumber ?? '',
      enabled: row.enabled,
    }))
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function update(method: PaymentSetting['method'], patch: Partial<PaymentSettingsInput>) {
    setSettings((current) => current.map((row) => row.method === method ? { ...row, ...patch } : row))
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      const result = await savePaymentSettingsAction(settings)
      if (!result.success) {
        setError(result.error ?? 'Settings မသိမ်းနိုင်ပါ')
        return
      }
      showToast('Payment settings သိမ်းဆည်းပြီးပါပြီ', 'success')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settings မသိမ်းနိုင်ပါ')
    } finally {
      setSaving(false)
    }
  }

  const previewSettings: PaymentSetting[] = settings.map((row) => ({
    method: row.method,
    displayName: row.displayName,
    accountNumber: row.method === 'MMQR' ? null : row.accountNumber,
    enabled: row.enabled,
  }))

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-zinc-900">Settings</h1>
        <p className="text-sm text-zinc-500 mt-1">Customer တွေ မြင်ရမည့် payment account details ကို ပြင်ဆင်ပါ</p>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Payment methods</h2>
          <p className="text-xs text-zinc-400 mt-1">ပိတ်ထားသောနည်းလမ်းများကို Telegram payment choices မှ ဖယ်ရှားမည်</p>
        </div>
        <div className="divide-y divide-zinc-100">
          {settings.map((row) => (
            <div key={row.method} className="px-5 py-4 grid grid-cols-1 lg:grid-cols-[120px_1fr_1fr_auto] gap-3 items-end">
              <div>
                <p className="text-sm font-semibold text-zinc-800">{labels[row.method]}</p>
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-zinc-600">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(event) => update(row.method, { enabled: event.target.checked })}
                    className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Enabled
                </label>
              </div>
              <label className="block">
                <span className="block text-xs text-zinc-500 mb-1">Display name</span>
                <input
                  value={row.displayName}
                  onChange={(event) => update(row.method, { displayName: event.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </label>
              <label className="block">
                <span className="block text-xs text-zinc-500 mb-1">Account number</span>
                <input
                  value={row.accountNumber}
                  disabled={row.method === 'MMQR'}
                  inputMode="numeric"
                  onChange={(event) => update(row.method, { accountNumber: event.target.value })}
                  placeholder={row.method === 'MMQR' ? 'MMQR display name only' : 'Digits only'}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:bg-zinc-50 disabled:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </label>
              <div className="text-xs text-zinc-400 pb-2">{accountHints[row.method]}</div>
            </div>
          ))}
        </div>
        <div className="px-5 py-4 border-t border-zinc-100 flex justify-end">
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#29b672] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#24a062] disabled:opacity-60"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save settings
          </button>
        </div>
      </section>

      <section className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100">
          <h2 className="text-sm font-semibold text-zinc-800">Customer preview</h2>
          <p className="text-xs text-zinc-400 mt-1">သိမ်းမည့်အချက်အလက်အတိုင်း customer မြင်ရမည့်စာသား</p>
        </div>
        <pre className="whitespace-pre-wrap px-5 py-4 text-sm leading-7 text-zinc-700 font-sans">{paymentInfoLinesFromSettings(previewSettings).join('\n')}</pre>
      </section>
    </div>
  )
}
