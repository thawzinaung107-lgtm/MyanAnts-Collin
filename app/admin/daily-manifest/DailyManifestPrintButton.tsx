'use client'

export default function DailyManifestPrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print rounded border border-zinc-400 bg-white px-4 py-2 text-sm font-medium text-black shadow-sm hover:bg-zinc-50"
    >
      ပရင့်ထုတ်ရန်
    </button>
  )
}
