'use client'

import { useState, useEffect, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { Menu } from 'lucide-react'
import AdminSidebar from './AdminSidebar'

const STORAGE_KEY = 'sidebar-collapsed'

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isPublic =
    pathname === '/admin/login' ||
    pathname.startsWith('/admin/auth/') ||
    pathname === '/admin/daily-manifest'

  // Desktop collapsed state — default expanded; localStorage read after mount to avoid SSR mismatch
  const [collapsed, setCollapsed] = useState(false)
  const [mounted, setMounted] = useState(false)

  // Mobile drawer state
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'true') setCollapsed(true)
    setMounted(true)
  }, [])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      localStorage.setItem(STORAGE_KEY, String(next))
      return next
    })
  }, [])

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  if (isPublic) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      {/* ── Mobile hamburger ── */}
      <button
        onClick={() => setMobileOpen(true)}
        className="md:hidden fixed top-3 left-3 z-50 p-2 bg-white shadow rounded-lg border border-zinc-200"
        aria-label="Open menu"
      >
        <Menu size={18} className="text-zinc-600" />
      </button>

      {/* ── Mobile backdrop ── */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/50 z-40"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Sidebar ── */}
      {/* suppressHydrationWarning because width classes depend on localStorage (client-only) */}
      <div suppressHydrationWarning>
        <AdminSidebar
          collapsed={mounted ? collapsed : false}
          onToggle={toggleCollapsed}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
      </div>

      {/* ── Main content ── */}
      <main
        suppressHydrationWarning
        className={`transition-all duration-200 ease-in-out ${
          mounted && collapsed ? 'md:ml-16' : 'md:ml-64'
        }`}
      >
        {children}
      </main>
    </div>
  )
}
