'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import type { SlipPreview } from '@/lib/payment-slips'

export default function PaymentSlip({ method, slipUrl, slipUnavailable }: SlipPreview & { method?: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [failedUrl, setFailedUrl] = useState<string>()
  const unavailable = slipUnavailable || (slipUrl && failedUrl === slipUrl)

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded bg-zinc-100 px-2 py-1 font-medium text-zinc-700">
        {method || 'မရွေးရသေး'}
      </span>
      {unavailable ? (
        <span className="text-red-700">Slip ဖွင့်မရပါ။ စာမျက်နှာ ပြန်ဖွင့်ပါ။</span>
      ) : slipUrl ? (
        <>
          <button type="button" aria-label="Slip အကြီးကြည့်ရန်" aria-haspopup="dialog"
            className="rounded border border-zinc-300 bg-white p-0.5 hover:border-emerald-500"
            onClick={() => dialog.current?.showModal()}>
            <Image src={slipUrl} unoptimized width={48} height={56} alt="ငွေလွှဲပြေစာ"
              className="h-14 w-12 object-contain" onError={() => setFailedUrl(slipUrl)} />
          </button>
          <dialog ref={dialog} aria-label="ငွေလွှဲပြေစာ" className="m-auto rounded-xl p-3 backdrop:bg-black/70">
            <form method="dialog" className="mb-2 flex items-center justify-between gap-4">
              <strong>ငွေလွှဲပြေစာ · {method}</strong>
              <button className="rounded bg-zinc-100 px-3 py-2 text-sm">ပိတ်ရန်</button>
            </form>
            <Image src={slipUrl} unoptimized width={1200} height={1600} alt="ငွေလွှဲပြေစာ အကြီး"
              className="max-h-[80vh] w-auto max-w-[85vw] object-contain" onError={() => setFailedUrl(slipUrl)} />
          </dialog>
        </>
      ) : method === 'Cash' ? (
        <span className="text-zinc-600">Slip မလိုပါ</span>
      ) : (
        <span className="text-amber-700">Slip မရသေး</span>
      )}
    </div>
  )
}
