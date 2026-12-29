'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import {
  ChevronDown,
  CalendarDays,
  CalendarClock,
  CreditCard,
  LayoutDashboard,
  Users,
  UserRound,
  Wallet,
  Package,
  ClipboardList,
  ClipboardCheck,
  DollarSign,
  Settings,
  MessageSquare,
  MapPin,
  Send,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react'
import { createBrowserClient } from '@/lib/supabase-browser'

const navItems = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/assignments', label: 'Assignments', icon: ClipboardList },
  { href: '/admin/bookings', label: 'Bookings', icon: CalendarDays },
  { href: '/admin/payment-queue', label: 'Payment Queue', icon: CreditCard },
  { href: '/admin/customers', label: 'Customers', icon: UserRound },
  { href: '/admin/bus-stops', label: 'Bus Stops', icon: MapPin },
  { href: '/admin/packages', label: 'Packages', icon: Package },
]

const opsNavItems = [
  { href: '/admin/feedback', label: 'Feedback', icon: MessageSquare },
  { href: '/admin/workers', label: 'Workers', icon: Users },
  { href: '/admin/worker-schedule', label: 'Worker Schedule', icon: CalendarClock },
  { href: '/admin/ops-tasks', label: 'Ops Tasks', icon: ClipboardCheck },
  { href: '/admin/follow-ups', label: 'Follow-Ups', icon: Send },
  { href: '/admin/payroll', label: 'Payroll', icon: Wallet },
  { href: '/admin/pricing', label: 'Pricing', icon: DollarSign },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
]

interface AdminSidebarProps {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onMobileClose: () => void
}

export default function AdminSidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
}: AdminSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [opsExpanded, setOpsExpanded] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem('sidebar-ops-expanded')
    if (saved !== null) setOpsExpanded(saved === 'true')
  }, [])

  function toggleOps() {
    const next = !opsExpanded
    setOpsExpanded(next)
    localStorage.setItem('sidebar-ops-expanded', String(next))
  }

  async function handleLogout() {
    const supabase = createBrowserClient()
    await supabase.auth.signOut()
    router.push('/admin/login')
    router.refresh()
  }

  function isHrefActive(href: string) {
    if (href === '/admin') {
      return pathname === '/admin'
    }
    return pathname.startsWith(href)
  }

  function renderNavItem({
    href,
    label,
    Icon,
    prefetch,
  }: {
    href: string
    label: string
    Icon: typeof LayoutDashboard
    prefetch?: boolean
  }) {
    const isActive = isHrefActive(href)
    return (
      <Link
        key={href}
        href={href}
        prefetch={prefetch}
        title={collapsed ? label : undefined}
        className={[
          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] transition-colors',
          collapsed ? 'justify-center px-0' : '',
          isActive
            ? 'bg-green-50 text-green-900 font-medium'
            : 'text-gray-700 hover:bg-gray-50 transition-colors',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Icon
          size={16}
          className={isActive ? 'text-green-700 shrink-0' : 'text-gray-600 shrink-0'}
          strokeWidth={2}
        />
        {!collapsed && (
          <span className="opacity-100 transition-opacity duration-200">
            {label}
          </span>
        )}
      </Link>
    )
  }

  return (
    <aside
      className={[
        // Base
        'fixed left-0 top-0 h-screen bg-white border-r border-zinc-200 flex flex-col z-40',
        'transition-all duration-200 ease-in-out overflow-y-auto overflow-x-hidden',
        // Desktop width
        collapsed ? 'w-16' : 'w-64',
        // Mobile: hidden by default, slide in when open
        mobileOpen
          ? 'translate-x-0 w-64'
          : '-translate-x-full md:translate-x-0',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* ── Brand ── */}
      <div
        className={`flex items-center justify-between border-b border-gray-100 mb-4 shrink-0 ${
          collapsed ? 'p-4' : 'p-5'
        }`}
      >
        {collapsed ? (
          <Image
            src="/icon.png"
            alt="MyanAnts"
            width={32}
            height={32}
            className="object-contain rounded-lg"
          />
        ) : (
          <div>
            <div className="flex items-center gap-3">
              <Image
                src="/logo.png"
                alt="MyanAnts"
                width={140}
                height={40}
                priority
                className="object-contain"
              />
            </div>
            <p className="text-[10px] text-gray-400 mt-1 ml-1">Admin System</p>
          </div>
        )}

        <div className="flex items-center gap-1">
          {/* Desktop collapse toggle — icon only */}
          <button
            onClick={onToggle}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex items-center justify-center p-1.5 rounded hover:bg-zinc-100 text-zinc-500"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>

          {/* Mobile close button */}
          <button
            onClick={onMobileClose}
            className="md:hidden p-1 rounded hover:bg-zinc-100 text-zinc-500"
            aria-label="Close menu"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── Nav links ── */}
      <nav className={`flex-1 py-4 space-y-0.5 ${collapsed ? 'px-2' : 'px-3'}`}>
        {navItems.map(({ href, label, icon: Icon }) =>
          renderNavItem({
            href,
            label,
            Icon,
            prefetch: href !== '/admin' ? false : undefined,
          })
        )}

        {!collapsed && (
          <button
            onClick={toggleOps}
            className="w-full flex items-center justify-between px-4 mt-6 mb-2 text-[11px] uppercase tracking-[2px] text-gray-400 font-medium hover:text-gray-600 transition-colors"
            type="button"
          >
            <span>OPS</span>
            <ChevronDown
              className={`size-3.5 transition-transform ${opsExpanded ? '' : '-rotate-90'}`}
            />
          </button>
        )}

        {(opsExpanded || collapsed) && (
          <div className="space-y-1">
            {opsNavItems.map(({ href, label, icon: Icon }) =>
              renderNavItem({ href, label, Icon, prefetch: false })
            )}
          </div>
        )}
      </nav>

      {/* ── Footer: logout ── */}
      <div className={`border-t border-zinc-100 shrink-0 ${collapsed ? 'px-2 py-2' : 'px-3 py-2'}`}>
        {/* Logout */}
        <button
          onClick={handleLogout}
          title={collapsed ? 'Logout' : undefined}
          className={[
            'flex items-center rounded-lg text-sm text-zinc-500 hover:text-red-500 hover:bg-red-50 transition-colors w-full',
            collapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <LogOut size={15} className="shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  )
}
