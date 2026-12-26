export default function BookingsLoading() {
  return (
    <div className="p-4 sm:p-6">
      <div className="animate-pulse space-y-4 rounded-xl border border-zinc-200 bg-white p-5">
        <div className="h-6 w-40 rounded bg-zinc-200" />
        <div className="h-10 w-full rounded bg-zinc-100" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-20 rounded-lg bg-zinc-100" />)}
        </div>
        {Array.from({ length: 5 }).map((_, index) => <div key={index} className="h-16 rounded-lg bg-zinc-100" />)}
      </div>
    </div>
  )
}
