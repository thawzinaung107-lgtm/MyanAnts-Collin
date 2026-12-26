export default function WorkersLoading() {
  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-16 md:pt-8 pb-8 space-y-6 animate-pulse">
      <div className="flex items-center justify-between"><div className="space-y-2"><div className="h-6 w-32 rounded bg-zinc-200" /><div className="h-4 w-48 rounded bg-zinc-100" /></div><div className="h-9 w-28 rounded-lg bg-zinc-200" /></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-24 rounded-xl bg-zinc-100" />)}</div>
      <div className="h-14 rounded-xl bg-zinc-100" />
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-16 border-b border-zinc-100 bg-zinc-50/40" />)}</div>
    </div>
  )
}
