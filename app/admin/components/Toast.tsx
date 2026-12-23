'use client'

import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

export type ToastVariant = 'success' | 'error' | 'info'

export interface ToastItem {
  id: string
  message: string
  variant: ToastVariant
}

interface Props {
  toast: ToastItem
  onClose: (id: string) => void
}

const variantStyles: Record<ToastVariant, string> = {
  success: 'bg-green-50 border-green-200 text-green-800',
  error: 'bg-red-50 border-red-200 text-red-800',
  info: 'bg-blue-50 border-blue-200 text-blue-800',
}

function VariantIcon({ variant }: { variant: ToastVariant }) {
  if (variant === 'success') return <CheckCircle2 size={16} className="text-green-600 shrink-0" />
  if (variant === 'error') return <AlertCircle size={16} className="text-red-600 shrink-0" />
  return <Info size={16} className="text-blue-600 shrink-0" />
}

export default function Toast({ toast, onClose }: Props) {
  return (
    <div
      className={`w-[320px] max-w-[90vw] rounded-xl border shadow-lg px-3 py-2.5
      flex items-start gap-2 animate-[slideIn_.2s_ease-out] ${variantStyles[toast.variant]}`}
      role="status"
      aria-live="polite"
    >
      <VariantIcon variant={toast.variant} />
      <p className="text-sm font-medium flex-1 break-words">{toast.message}</p>
      <button
        type="button"
        onClick={() => onClose(toast.id)}
        className="opacity-60 hover:opacity-100 transition-opacity"
        aria-label="Close notification"
      >
        <X size={14} />
      </button>
    </div>
  )
}
