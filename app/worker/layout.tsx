import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: 'MyanAnts Worker',
}

export const viewport: Viewport = {
  themeColor: '#1d4ed8',
}

export default function WorkerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="manifest" href="/worker-manifest.webmanifest" />
      <main className="min-h-screen bg-zinc-50">
        <div className="mx-auto min-h-screen max-w-md bg-zinc-50">{children}</div>
      </main>
    </>
  )
}
