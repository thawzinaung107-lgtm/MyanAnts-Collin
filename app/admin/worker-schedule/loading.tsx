export default function WorkerScheduleLoading() {
  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-8 space-y-6 animate-pulse">
      <div className="flex items-center justify-between"><div className="space-y-2"><div className="h-6 w-48 rounded bg-zinc-200" /><div className="h-4 w-64 rounded bg-zinc-100" /></div><div className="h-9 w-32 rounded-lg bg-zinc-200" /></div>
      <div className="h-12 rounded-xl bg-zinc-100" />
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="h-12 bg-zinc-50 border-b border-zinc-100" />
        {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-14 border-b border-zinc-100 bg-zinc-50/40" />)}
      </div>
    </div>
  )
}
