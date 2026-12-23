import type { BookingStatus } from '@/types/database'

interface StatusConfig {
  label: string
  dot: string
  classes: string
}

const STATUS_CONFIG: Record<BookingStatus, StatusConfig> = {
  pending: {
    label: 'Pending',
    dot: 'bg-gray-400',
    classes: 'bg-gray-100 text-gray-700 ring-gray-200',
  },
  pending_assignment: {
    label: 'Pending Worker',
    dot: 'bg-amber-400',
    classes: 'bg-amber-100 text-amber-800 ring-amber-200',
  },
  assigned: {
    label: 'Assigned',
    dot: 'bg-blue-500',
    classes: 'bg-blue-100 text-blue-800 ring-blue-200',
  },
  in_progress: {
    label: 'In Progress',
    dot: 'bg-violet-500 animate-pulse',
    classes: 'bg-violet-100 text-violet-800 ring-violet-200',
  },
  completed: {
    label: 'Completed',
    dot: 'bg-green-500',
    classes: 'bg-green-100 text-green-800 ring-green-200',
  },
  cancelled: {
    label: 'Cancelled',
    dot: 'bg-red-400',
    classes: 'bg-red-100 text-red-700 ring-red-200',
  },
}

interface Props {
  status: BookingStatus
  /** Show animated dot indicator — default true */
  showDot?: boolean
  size?: 'sm' | 'md'
}

export default function StatusBadge({ status, showDot = true, size = 'sm' }: Props) {
  const cfg = STATUS_CONFIG[status]
  const px = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset ${px} ${cfg.classes}`}
    >
      {showDot && (
        <span className={`inline-block h-1.5 w-1.5 rounded-full flex-shrink-0 ${cfg.dot}`} />
      )}
      {cfg.label}
    </span>
  )
}
