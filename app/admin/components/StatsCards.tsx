import {
  CalendarDays, Clock, UserCheck, Loader2, CheckCircle, Banknote,
} from 'lucide-react'
import type { DashboardStats } from '../page'

const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n)

interface CardProps {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
}

function StatCard({ label, value, sub, icon }: CardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 border-l-4 border-l-[#29b672] p-4 flex items-start gap-3">
      <div className="text-[#29b672] flex-shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-400 tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</p>
        <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
      </div>
    </div>
  )
}

export default function StatsCards({
  stats,
  rangeLabel = 'ယနေ့',
}: {
  stats: DashboardStats
  rangeLabel?: string
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      <StatCard
        label={`${rangeLabel} Jobs`}
        value={stats.totalToday}
        sub="scheduled"
        icon={<CalendarDays className="w-4 h-4" />}
      />
      <StatCard
        label="Worker မရသေးသော"
        value={stats.pendingAssignment}
        sub="assignment လိုသည်"
        icon={<Clock className="w-4 h-4" />}
      />
      <StatCard
        label="Assigned"
        value={stats.assigned}
        sub="worker confirmed"
        icon={<UserCheck className="w-4 h-4" />}
      />
      <StatCard
        label="In Progress"
        value={stats.inProgress}
        sub="လုပ်ဆောင်နေဆဲ"
        icon={<Loader2 className="w-4 h-4" />}
      />
      <StatCard
        label={`${rangeLabel} ပြီးဆုံး`}
        value={stats.completedToday}
        sub="jobs finished"
        icon={<CheckCircle className="w-4 h-4" />}
      />
      <StatCard
        label={`${rangeLabel} Revenue`}
        value={`${fmt(stats.todayRevenue)} ကျပ်`}
        sub="cancelled မပါ"
        icon={<Banknote className="w-4 h-4" />}
      />
    </div>
  )
}
