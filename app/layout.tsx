import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: {
    default: 'MyanAnts Admin',
    template: '%s | MyanAnts Admin',
  },
  description: 'MyanAnts AI Booking Agent System',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="my">
      <body>{children}</body>
    </html>
  )
}
