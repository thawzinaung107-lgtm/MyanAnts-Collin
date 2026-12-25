'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ArrowUp, ArrowUpRight, CheckCircle2, ChevronDown, RefreshCw } from 'lucide-react'
import { formatDate, formatMMK, shiftToSlot } from '@/lib/admin-formatters'
import PaymentSlip from '@/app/admin/components/PaymentSlip'
import PaymentConfirmCard from '@/app/admin/components/PaymentConfirmCard'
import { useToast } from '@/app/admin/components/ToastProvider'
import type { QueueBooking } from './queue'

const yangonTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Yangon', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
})

function waitTime(createdAt: number, now: number) {
  const minutes = Math.floor((now - createdAt) / 60_000)
  if (minutes < 1) return 'ယခုလေးတင်'
  if (minutes < 60) return `${minutes} မိနစ်ကြာပြီ`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} နာရီကြာပြီ`
  return `${Math.floor(hours / 24)} ရက်ကြာပြီ`
}

function Channel({ requests }: Pick<QueueBooking, 'requests'>) {
  const request = requests?.[0]
  const channel = request?.source_channel || request?.source
  if (channel === 'telegram') return <span className="bg-sky-50 text-sky-700 rounded-full px-2 py-1">Telegram</span>
  if (channel === 'messenger') return <span className="bg-indigo-50 text-indigo-700 rounded-full px-2 py-1">Messenger</span>
  return <span>{channel || '—'}</span>
}

const columns = 'grid-cols-2 gap-4 items-center sm:grid-cols-3 xl:grid-cols-[1.25fr_1.05fr_1.5fr_1.2fr_1fr_auto]'

export default function PaymentQueue({ rows, totalAmount, initialTime }: {
  rows: QueueBooking[]
  totalAmount: number
  initialTime: number
}) {
  const router = useRouter()
  const { showToast } = useToast()
  const [expanded, setExpanded] = useState<string | null>(null)
  const [now, setNow] = useState(initialTime)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="max-w-[1600px] mx-auto p-4 pt-16 md:p-6">
      <section className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-4 p-5 border-b border-zinc-100">
          <h1 className="text-xl font-bold text-zinc-900">Payment Queue</h1>
          <div className="flex flex-wrap gap-5 items-center" aria-live="polite">
            <div>
              <p className="text-xs text-zinc-500">အတည်ပြုရန်</p>
              <p className="font-semibold text-zinc-900">{rows.length} ခု</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">စုစုပေါင်းငွေ</p>
              <p className="font-semibold text-zinc-900">{formatMMK(totalAmount)}</p>
            </div>
            <button onClick={() => router.refresh()} aria-label="စာရင်းပြန်ဖွင့်ရန်"
              className="p-2 rounded-lg text-zinc-600 border border-zinc-200 hover:bg-zinc-50">
              <RefreshCw size={16} />
            </button>
          </div>
        </header>

        {rows.length === 0 ? (
          <div className="text-center text-sm text-zinc-500 py-16">
            <CheckCircle2 className="mx-auto mb-3 text-emerald-600" size={28} />
            အတည်ပြုရန် ငွေပေးချေမှု မရှိပါ။
          </div>
        ) : (
          <>
            <div className={`${columns} hidden xl:grid bg-zinc-50 px-5 py-3 text-xs font-medium text-zinc-500`}>
              <span>Booking / Channel</span>
              <span>Customer</span>
              <span>ဝန်ဆောင်မှု / အဆိုင်း</span>
              <span className="flex items-center gap-1">တင်ချိန် (MMT) <ArrowUp size={14} /></span>
              <span className="text-right">ပမာဏ</span>
              <span className="w-28" />
            </div>
            <ul className="divide-y divide-zinc-100">
              {rows.map(row => {
                const isOpen = expanded === row?.id
                const created = Date.parse(row?.created_at)
                return (
                  <li key={row?.id} className={isOpen ? 'bg-emerald-50/40' : 'hover:bg-zinc-50/50'}>
                    <div className={`grid ${columns} px-5 py-4 text-sm text-zinc-800 break-words`}>
                      <div>
                        <Link href={`/admin/bookings/${row?.id}`} prefetch={false}
                          className="text-xs sm:text-sm font-semibold text-green-800 underline underline-offset-2">
                          {row?.booking_number}<ArrowUpRight size={13} className="hidden xl:inline ml-0.5" />
                        </Link>
                        <div className="text-xs mt-2"><Channel requests={row?.requests} /></div>
                      </div>
                      <div>
                        <p className="font-medium">{row?.customer?.name || '—'}</p>
                        <p className="mt-1 text-xs text-zinc-500">{row?.customer?.phone || '—'}</p>
                      </div>
                      <div>
                        <p className="font-medium">{row?.service?.name || '—'}</p>
                        <p className="text-xs mt-1">{formatDate(row?.service_date)}</p>
                        <p className="text-xs text-zinc-500">{shiftToSlot(row?.shift, row?.service?.duration_hours)}</p>
                      </div>
                      <div>
                        {Number.isFinite(created) ? (
                          <>
                            <p className="font-medium">{waitTime(created, now)}</p>
                            <time dateTime={row?.created_at} className="text-xs text-zinc-500">
                              {yangonTime.format(created)}<span className="xl:hidden"> MMT</span>
                            </time>
                          </>
                        ) : '—'}
                      </div>
                      <div className="flex flex-col gap-2 xl:items-end">
                        <p className="font-semibold tabular-nums">{formatMMK(row?.total_price)}</p>
                        <PaymentSlip method={row?.telegram_payment_method ?? row?.payment_channel}
                          slipUrl={row?.slipUrl} slipUnavailable={row?.slipUnavailable} />
                      </div>
                      <button aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : row?.id)}
                        className="w-28 flex justify-center items-center gap-1 rounded-lg bg-[#29b672] hover:bg-[#24a062] text-white py-2 text-sm font-medium">
                        {isOpen ? 'ပိတ်ရန်' : 'အတည်ပြုရန်'}
                        <ChevronDown size={15} className={isOpen ? 'rotate-180' : ''} />
                      </button>
                    </div>
                    {isOpen && (
                      <div className="max-w-md ml-auto px-5 pb-4">
                        <PaymentConfirmCard
                          key={row?.telegram_payment_method}
                          selectedMethod={row?.telegram_payment_method}
                          bookingId={row?.id}
                          totalPrice={row?.total_price}
                          paymentConfirmedAt={null}
                          paymentChannel={row?.payment_channel}
                          paymentRef={row?.payment_ref}
                          onConfirmed={() => {
                            setExpanded(current => current === row?.id ? null : current)
                            showToast(`${row?.booking_number} ငွေလက်ခံပြီးပါပြီ။`, 'success')
                            router.refresh()
                          }}
                        />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
