// Next.js App Router loading convention.
// Automatically shown while the AdminPage server component is fetching.
// Mirrors the real layout: header + 6 stat cards + filter bar + 4 table rows.

export default function AdminLoading() {
  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-8 w-44 bg-zinc-200 animate-pulse rounded-lg" />
          <div className="h-4 w-32 bg-zinc-100 animate-pulse rounded" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-9 w-36 bg-zinc-200 animate-pulse rounded-lg" />
          <div className="h-9 w-48 bg-zinc-100 animate-pulse rounded-lg" />
        </div>
      </div>

      {/* Stats cards — 6 placeholders */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-20 bg-zinc-100 animate-pulse rounded-xl"
            style={{ animationDelay: `${i * 60}ms` }}
          />
        ))}
      </div>

      {/* Filter bar */}
      <div className="h-12 w-full bg-zinc-100 animate-pulse rounded-xl" />

      {/* Booking table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
        {/* Table header bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-100">
          <div className="h-5 w-28 bg-zinc-100 animate-pulse rounded" />
          <div className="h-4 w-40 bg-zinc-100 animate-pulse rounded" />
        </div>

        {/* Column headers */}
        <div className="flex items-center gap-4 px-5 py-3 bg-zinc-50 border-b border-zinc-100">
          {[48, 36, 44, 40, 28, 32, 36, 28].map((w, i) => (
            <div
              key={i}
              className="h-3 bg-zinc-200 animate-pulse rounded"
              style={{ width: `${w}px`, animationDelay: `${i * 40}ms` }}
            />
          ))}
        </div>

        {/* 4 row placeholders */}
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-6 px-5 py-4 border-b border-zinc-50"
            style={{ animationDelay: `${i * 80}ms` }}
          >
            {/* Booking # */}
            <div className="space-y-1.5">
              <div className="h-3.5 w-36 bg-zinc-100 animate-pulse rounded" />
              <div className="h-3 w-20 bg-zinc-100 animate-pulse rounded" />
            </div>
            {/* Customer */}
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 bg-zinc-100 animate-pulse rounded" />
              <div className="h-3 w-24 bg-zinc-100 animate-pulse rounded" />
            </div>
            {/* Service */}
            <div className="space-y-1.5">
              <div className="h-3.5 w-40 bg-zinc-100 animate-pulse rounded" />
              <div className="h-3 w-28 bg-zinc-100 animate-pulse rounded" />
            </div>
            {/* Date */}
            <div className="h-3.5 w-28 bg-zinc-100 animate-pulse rounded" />
            {/* Branch */}
            <div className="h-5 w-16 bg-zinc-100 animate-pulse rounded-full" />
            {/* Status */}
            <div className="h-5 w-20 bg-zinc-100 animate-pulse rounded-full" />
            {/* Total — pushed right */}
            <div className="ml-auto h-4 w-24 bg-zinc-100 animate-pulse rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}
