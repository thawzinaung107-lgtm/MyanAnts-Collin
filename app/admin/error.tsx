'use client'

// Next.js App Router error boundary — MUST be 'use client'.
// Catches any error thrown by AdminPage (server component) during rendering.
// reset() re-attempts the server render, which retries the Supabase fetch.

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
      <div className="inline-flex flex-col items-center gap-4">
        <p className="text-zinc-700 text-sm font-medium">Data ရယူ၍ မရပါ</p>
        <p className="text-zinc-400 text-xs">
          {error?.message ?? 'Dashboard failed to load'}
        </p>
        <button
          onClick={() => reset()}
          className="text-sm px-5 py-2 bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e] transition-colors"
        >
          ပြန်ကြိုးစားမည်
        </button>
      </div>
    </div>
  )
}
