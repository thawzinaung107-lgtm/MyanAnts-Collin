'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import Toast, { type ToastItem, type ToastVariant } from './Toast'

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void
  dismissToast: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timersRef = useRef<Record<string, number>>({})

  const dismissToast = useCallback((id: string) => {
    try {
      const timerId = timersRef.current?.[id]
      if (timerId) {
        window.clearTimeout(timerId)
        delete timersRef.current[id]
      }
      setToasts((prev) => prev.filter((t) => t.id !== id))
    } catch {
      // no-op: avoid crashing admin UI for notification issues
    }
  }, [])

  const showToast = useCallback((message: string, variant: ToastVariant = 'info') => {
    try {
      const id =
        typeof crypto !== 'undefined' && crypto?.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`

      setToasts((prev) => [...prev, { id, message, variant }])

      const timeoutId = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
        if (timersRef.current?.[id]) delete timersRef.current[id]
      }, 3000)

      timersRef.current[id] = timeoutId
    } catch {
      // no-op: toast should never break the page
    }
  }, [])

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onClose={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
