export default function PaymentQueueLoading() {
  return (
    <div className="max-w-[1600px] mx-auto p-4 pt-16 md:p-6 animate-pulse">
      <div className="bg-white rounded-xl border border-zinc-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-4 p-5 border-b border-zinc-100">
          <div className="h-6 w-40 rounded bg-zinc-200" />
          <div className="h-9 w-48 rounded-lg bg-zinc-100" />
        </div>
        <div className="hidden xl:grid grid-cols-6 gap-4 bg-zinc-50 px-5 py-3">
          {Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-3 rounded bg-zinc-200" />)}
        </div>
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="grid grid-cols-2 gap-4 items-center px-5 py-5 border-b border-zinc-100 sm:grid-cols-3 xl:grid-cols-6">
            <div className="space-y-2"><div className="h-4 w-28 rounded bg-zinc-100" /><div className="h-3 w-20 rounded bg-zinc-100" /></div>
            <div className="space-y-2"><div className="h-4 w-32 rounded bg-zinc-100" /><div className="h-3 w-24 rounded bg-zinc-100" /></div>
            <div className="space-y-2"><div className="h-4 w-36 rounded bg-zinc-100" /><div className="h-3 w-24 rounded bg-zinc-100" /></div>
            <div className="h-4 w-28 rounded bg-zinc-100" />
            <div className="h-4 w-24 rounded bg-zinc-100" />
            <div className="h-9 w-28 rounded-lg bg-zinc-200" />
          </div>
        ))}
      </div>
    </div>
  )
}
