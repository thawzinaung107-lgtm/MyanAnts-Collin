'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardCheck, Clock, CheckCircle2, Loader2, X } from 'lucide-react'
import type { OpsTask } from '@/types/messaging'
import { formatDate } from '@/lib/admin-formatters'
import { markOpsTaskDoneAction } from './actions'

type FilterStatus = 'pending' | 'completed' | 'all'

export default function OpsTasksClient({ tasks }: { tasks: OpsTask[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState<FilterStatus>('pending')
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null)

  const pendingCount = useMemo(() => tasks.filter((t) => t?.status === 'pending').length, [tasks])
  const completedCount = useMemo(() => tasks.filter((t) => t?.status === 'completed').length, [tasks])

  const displayed = useMemo(() => {
    if (filter === 'all') return tasks
    return tasks.filter((t) => t?.status === filter)
  }, [tasks, filter])

  async function handleMarkDone(taskId: string) {
    setLoadingId(taskId)
    try {
      await markOpsTaskDoneAction(taskId)
      router.refresh()
      showToast({ type: 'ok', msg: 'Task completed' })
    } catch (err) {
      showToast({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' })
    } finally {
      setLoadingId(null)
    }
  }

  function showToast(t: typeof toast, ms = 3000) {
    setToast(t)
    setTimeout(() => setToast(null), ms)
  }

  function typeBadgeColor(type: string): string {
    switch (type) {
      case 'booking_confirmed':
        return 'bg-blue-50 text-blue-700'
      case 'worker_assigned':
        return 'bg-purple-50 text-purple-700'
      case 'payment_reminder':
        return 'bg-amber-50 text-amber-700'
      default:
        return 'bg-zinc-100 text-zinc-600'
    }
  }

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Toast */}
        {toast && (
          <div
            className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-xl
              shadow-lg text-sm font-medium transition-all
              ${toast.type === 'error'
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-green-50 text-green-700 border border-green-200'
              }`}
          >
            {toast.msg}
            <button onClick={() => setToast(null)} className="text-current opacity-60 hover:opacity-100">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Header */}
        <div>
          <h1 className="text-xl font-bold text-zinc-900">Ops Tasks</h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            {pendingCount} pending · {completedCount} completed
          </p>
        </div>

        {/* Filter pills */}
        <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3.5 shadow-sm">
          <div className="flex items-center gap-2">
            {([
              { key: 'pending' as const, label: 'Pending', icon: Clock },
              { key: 'completed' as const, label: 'Completed', icon: CheckCircle2 },
              { key: 'all' as const, label: 'All', icon: ClipboardCheck },
            ]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  filter === tab.key
                    ? 'bg-[#29b672] text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 border border-zinc-200'
                }`}
              >
                <tab.icon size={13} />
                {tab.label}
              </button>
            ))}
            <div className="ml-auto">
              <span className="text-sm text-zinc-500">
                <span className="font-semibold text-zinc-800">{displayed.length}</span> tasks
              </span>
            </div>
          </div>
        </div>

        {/* Tasks list */}
        {displayed.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-xl py-20 flex flex-col items-center gap-3 text-center">
            <ClipboardCheck size={32} className="text-zinc-200" />
            <p className="text-sm text-zinc-500">
              {filter === 'pending' ? 'Pending task မရှိပါ' : 'Task မရှိပါ'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayed.map((task) => (
              <div
                key={task.id}
                className={`bg-white border rounded-xl p-4 shadow-sm transition-colors ${
                  task?.status === 'completed'
                    ? 'border-zinc-100 opacity-70'
                    : 'border-zinc-200'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-2">
                    {/* Type badge + status */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${typeBadgeColor(task?.type ?? '')}`}>
                        {task?.type ?? 'unknown'}
                      </span>
                      {task?.status === 'completed' && (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700">
                          Completed
                        </span>
                      )}
                      {task?.reason && (
                        <span className="text-xs text-zinc-400">
                          {task.reason}
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <p className="text-sm text-zinc-700 whitespace-pre-wrap break-words">
                      {task?.content ?? '—'}
                    </p>

                    {/* Meta */}
                    <div className="flex items-center gap-4 text-xs text-zinc-400">
                      {task?.customer_phone && (
                        <span>Phone: {task.customer_phone}</span>
                      )}
                      <span>{formatDate(task?.created_at ?? '')}</span>
                      {task?.completed_at && (
                        <span>Done: {formatDate(task.completed_at)}</span>
                      )}
                    </div>
                  </div>

                  {/* Mark Done button */}
                  {task?.status === 'pending' && (
                    <button
                      onClick={() => handleMarkDone(task.id)}
                      disabled={loadingId === task.id}
                      className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5
                        bg-[#29b672] text-white rounded-lg hover:bg-[#34c47e]
                        disabled:opacity-60 transition-colors shrink-0"
                    >
                      {loadingId === task.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={13} />
                      )}
                      Mark Done
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
