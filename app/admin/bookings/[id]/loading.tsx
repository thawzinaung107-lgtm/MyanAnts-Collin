export default function BookingDetailLoading() {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6 animate-pulse">
      <div className="space-y-3"><div className="h-4 w-24 rounded bg-zinc-100" /><div className="h-7 w-48 rounded bg-zinc-200" /></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6"><div className="lg:col-span-2 space-y-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-48 rounded-xl border border-zinc-200 bg-white" />)}</div><div className="h-72 rounded-xl border border-zinc-200 bg-white" /></div>
    </div>
  )
}
