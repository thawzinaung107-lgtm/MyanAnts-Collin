'use client'

import { useState, useEffect, useRef } from 'react'
import { MoreHorizontal } from 'lucide-react'

export interface RowMenuItem {
  label: string
  onClick: () => void
  className?: string
  icon?: React.ReactNode
}

export default function RowMenu({ items }: { items: RowMenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Close when mousedown outside this menu's popover or trigger
  useEffect(() => {
    function handler(ev: MouseEvent) {
      const target = ev.target as Node
      if (popoverRef.current?.contains(target)) return
      if (triggerRef.current?.contains(target)) return
      setPos(null)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <>
      {/* Fixed-position dropdown */}
      {pos && (
        <div
          ref={popoverRef}
          style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 200 }}
          className="bg-white rounded-xl shadow-xl border border-zinc-200 py-1 w-52"
        >
          {items.map((item, i) => (
            <button
              key={i}
              onClick={() => {
                setPos(null)
                item.onClick()
              }}
              className={`w-full text-left px-4 py-2.5 text-sm flex items-center gap-2.5
                transition-colors hover:bg-zinc-50
                ${item.className ?? 'text-zinc-700'}`}
            >
              {item.icon && (
                <span className="flex-shrink-0 w-4 h-4 flex items-center justify-center">
                  {item.icon}
                </span>
              )}
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Trigger */}
      <button
        ref={triggerRef}
        onClick={(e) => {
          e.stopPropagation()
          if (pos) {
            setPos(null)
            return
          }
          const rect = e.currentTarget.getBoundingClientRect()
          setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right })
        }}
        className="p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-lg transition-colors"
        aria-label="Actions"
      >
        <MoreHorizontal size={16} />
      </button>
    </>
  )
}
