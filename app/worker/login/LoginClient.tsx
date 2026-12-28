'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { workerLoginAction } from '@/app/worker/actions'
import InstallAppBanner from '@/app/worker/components/InstallAppBanner'

export default function LoginClient() {
  const router = useRouter()
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const result = await workerLoginAction(phone, pin)
      if (!result.ok) {
        setError(result.error ?? 'ဝင်ရောက်၍ မရပါ။')
        return
      }
      router.replace('/worker')
      router.refresh()
    } catch {
      setError('ဝင်ရောက်၍ မရပါ။ ထပ်စမ်းကြည့်ပါ။')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col px-5 py-10">
      <div className="flex-1">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl bg-blue-700 text-2xl font-black tracking-tight text-white shadow-sm">MA</div>
          <h1 className="text-2xl font-bold text-zinc-950">MyanAnts Worker</h1>
          <p className="mt-2 text-sm text-zinc-600">Worker WebApp သို့ ဝင်ရောက်ပါ</p>
        </div>

        <form onSubmit={submit} className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div>
            <label htmlFor="worker-phone" className="mb-2 block text-sm font-bold text-zinc-900">ဖုန်းနံပါတ်</label>
            <input
              id="worker-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="min-h-[52px] w-full rounded-xl border border-zinc-300 px-4 text-lg text-zinc-950 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200"
              placeholder="09xxxxxxxxx"
              required
            />
          </div>
          <div>
            <label htmlFor="worker-pin" className="mb-2 block text-sm font-bold text-zinc-900">PIN (ဂဏန်း ၄–၆ လုံး)</label>
            <input
              id="worker-pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              pattern="[0-9]{4,6}"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              className="min-h-[52px] w-full rounded-xl border border-zinc-300 px-4 text-lg tracking-[0.3em] text-zinc-950 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200"
              placeholder="••••"
              required
            />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-3 text-sm font-medium leading-6 text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="min-h-[52px] w-full rounded-xl bg-blue-700 px-4 py-3 text-base font-bold text-white shadow-sm active:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'ဝင်နေပါသည်…' : 'ဝင်မည်'}
          </button>
        </form>

        <div className="mt-5">
          <InstallAppBanner />
        </div>
      </div>
      <p className="pt-8 text-center text-xs text-zinc-500">MyanAnts ဝန်ထမ်းအသုံးပြုရန်</p>
    </div>
  )
}
