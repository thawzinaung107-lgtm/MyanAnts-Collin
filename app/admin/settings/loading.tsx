export default function SettingsLoading() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-pulse">
      <div className="space-y-2"><div className="h-6 w-32 rounded bg-zinc-200" /><div className="h-4 w-96 max-w-full rounded bg-zinc-100" /></div>
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden"><div className="h-20 border-b border-zinc-100 bg-zinc-50/40" />{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-24 border-b border-zinc-100" />)}<div className="h-16 bg-zinc-50/40" /></div>
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden"><div className="h-20 border-b border-zinc-100 bg-zinc-50/40" /><div className="h-36" /></div>
    </div>
  )
}
