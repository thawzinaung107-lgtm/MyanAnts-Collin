// Force this page to always server-render on demand (uses live DB date).
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { supabaseAdmin } from '@/lib/supabase'
import { formatMMK } from '@/lib/admin-formatters'
import DailyManifestPrintButton from './DailyManifestPrintButton'

// ── Myanmar timezone (UTC+6:30) ──────────────────────────────────────────────
// Vercel runs in UTC; Myanmar is UTC+6:30. We add 6h30m to get the correct
// local date before truncating to YYYY-MM-DD.
function getMyanmarToday(): string {
  const now = new Date()
  const myanmarOffsetMs = (6 * 60 + 30) * 60 * 1000
  const myanmarNow = new Date(now.getTime() + myanmarOffsetMs)
  return myanmarNow.toISOString().split('T')[0]
}

// ── Types ─────────────────────────────────────────────────────────────────────

type AssignmentRow = {
  worker_id?: string | null
  is_lead?: boolean | null
  assignment_status?: string | null
  worker?: {
    name?: string | null
    tier?: string | null
  } | null
}

type ManifestRow = {
  id?: string | null
  booking_number?: string | null
  shift?: string | null
  status?: string | null
  team_size?: number | null
  total_price?: number | null
  payment_confirmed_at?: string | null
  special_notes?: string | null
  created_at?: string | null
  customer?: {
    name?: string | null
    phone?: string | null
    township?: string | null
  } | null
  service?: {
    name?: string | null
    duration_hours?: number | null
  } | null
  assignments?: AssignmentRow[] | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function shiftLabel(shift: string | null | undefined): string {
  if (shift === 'morning') return '9:00 AM – 12:00 PM'
  if (shift === 'noon') return '2:00 PM – 5:00 PM'
  if (shift === 'full_day') return '9:00 AM – 5:00 PM'
  return shift ?? '—'
}

function statusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'pending': return 'Pending'
    case 'pending_assignment': return 'Worker မရသေး'
    case 'assigned': return 'Worker ရပြီ'
    case 'in_progress': return 'လုပ်ဆဲ'
    case 'completed': return 'ပြီးပြီ'
    case 'cancelled': return 'ဖျက်သိမ်းပြီ'
    default: return status ?? '—'
  }
}

function workerNames(assignments: AssignmentRow[] | null | undefined): string {
  if (!assignments || assignments.length === 0) return 'မရှိသေး'
  const accepted = assignments.filter(
    (a) => a?.assignment_status === 'accepted' || a?.assignment_status === 'completed',
  )
  const relevant = accepted.length > 0 ? accepted : assignments
  return (
    relevant
      .map((a) => {
        const name = a?.worker?.name ?? '—'
        return a?.is_lead ? `${name} (Lead)` : name
      })
      .join(', ') || 'မရှိသေး'
  )
}

// ── Row table sub-component ───────────────────────────────────────────────────

function RowTable({ bookings }: { bookings: ManifestRow[] }) {
  if (bookings.length === 0) {
    return <p className="py-4 text-sm text-zinc-500 italic">—</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse border border-black text-left text-xs">
        <thead>
          <tr className="bg-zinc-100 print:bg-zinc-200">
            <th className="border border-black px-2 py-1.5 font-semibold">#</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Customer</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Phone</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Township</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Service</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Shift</th>
            <th className="border border-black px-2 py-1.5 font-semibold text-center">Team</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Workers</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Status</th>
            <th className="border border-black px-2 py-1.5 font-semibold text-right">Total</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Payment</th>
            <th className="border border-black px-2 py-1.5 font-semibold">Notes</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b, i) => {
            const paid = !!b?.payment_confirmed_at
            return (
              <tr
                key={`${b?.booking_number ?? i}-${i}`}
                className="even:bg-zinc-50 print:even:bg-zinc-100"
              >
                <td className="border border-black px-2 py-1.5 font-mono text-xs">
                  {b?.booking_number ?? '—'}
                </td>
                <td className="border border-black px-2 py-1.5 font-medium">
                  {b?.customer?.name ?? '—'}
                </td>
                <td className="border border-black px-2 py-1.5">
                  {b?.customer?.phone ?? '—'}
                </td>
                <td className="border border-black px-2 py-1.5">
                  {b?.customer?.township ?? '—'}
                </td>
                <td className="border border-black px-2 py-1.5">
                  {b?.service?.name ?? '—'}
                </td>
                <td className="border border-black px-2 py-1.5 whitespace-nowrap">
                  {shiftLabel(b?.shift)}
                </td>
                <td className="border border-black px-2 py-1.5 text-center">
                  {b?.team_size ?? 1}
                </td>
                <td className="border border-black px-2 py-1.5">
                  {workerNames(b?.assignments)}
                </td>
                <td className="border border-black px-2 py-1.5 whitespace-nowrap">
                  {statusLabel(b?.status)}
                </td>
                <td className="border border-black px-2 py-1.5 text-right whitespace-nowrap">
                  {formatMMK(Number(b?.total_price ?? 0) || 0)}
                </td>
                <td
                  className={`border border-black px-2 py-1.5 whitespace-nowrap font-medium ${
                    paid ? 'text-green-700' : 'text-red-700'
                  }`}
                >
                  {paid ? 'ငွေပေးပြီး ✓' : 'ငွေ မရသေး'}
                </td>
                <td className="border border-black px-2 py-1.5 whitespace-pre-wrap max-w-[160px]">
                  {b?.special_notes?.trim() ? b.special_notes : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function DailyManifestPage() {
  const today = getMyanmarToday()

  const titleDate = new Date(`${today}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const { data: rows, error } = await supabaseAdmin
    .from('bookings')
    .select(
      `
      id,
      booking_number,
      shift,
      status,
      team_size,
      total_price,
      payment_confirmed_at,
      special_notes,
      created_at,
      customer:customers!inner(name, phone, township),
      service:services!inner(name, duration_hours),
      assignments:booking_assignments(
        worker_id,
        is_lead,
        assignment_status,
        worker:workers(name, tier)
      )
    `
    )
    .eq('service_date', today)
    .neq('status', 'cancelled')
    .order('shift', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) {
    return (
      <div className="min-h-screen bg-white p-8 text-black">
        <p className="text-red-700">
          Manifest မဖတ်နိုင်ပါ: {error?.message ?? 'unknown error'}
        </p>
        <Link
          href="/admin"
          className="no-print mt-4 inline-block text-blue-700 underline"
        >
          Admin သို့ ပြန်သွားရန်
        </Link>
      </div>
    )
  }

  const list = (rows ?? []) as ManifestRow[]

  // Group by shift — including full_day
  const morning = list.filter((r) => r?.shift === 'morning')
  const noon = list.filter((r) => r?.shift === 'noon')
  const fullDay = list.filter((r) => r?.shift === 'full_day')
  const other = list.filter(
    (r) => r?.shift !== 'morning' && r?.shift !== 'noon' && r?.shift !== 'full_day',
  )

  // Summary stats
  let totalRevenue = 0
  let paidCount = 0
  let pendingCount = 0
  for (const r of list) {
    totalRevenue += Number(r?.total_price ?? 0) || 0
    if (r?.payment_confirmed_at) paidCount += 1
    else pendingCount += 1
  }

  return (
    <div className="min-h-screen bg-white p-6 text-black print:p-2">
      {/* Print styles */}
      <style>{`
        @page { size: A4 landscape; margin: 10mm; }
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          table { page-break-inside: auto; }
          tr { page-break-inside: avoid; }
        }
      `}</style>

      {/* Screen-only controls */}
      <div className="no-print mb-6 flex flex-wrap items-center gap-4">
        <DailyManifestPrintButton />
        <Link
          href="/admin"
          className="text-sm text-blue-700 underline hover:text-blue-900"
        >
          Admin သို့ ပြန်သွားရန်
        </Link>
      </div>

      {/* Header */}
      <header className="mb-6 border-b-2 border-black pb-4">
        <h1 className="text-2xl font-bold tracking-tight">
          MyanAnts Daily Manifest
        </h1>
        <p className="mt-0.5 text-base text-zinc-700">{titleDate}</p>
        <p className="text-xs text-zinc-500">
          Myanmar Time (UTC+6:30) · {today}
        </p>
      </header>

      {/* Empty state */}
      {list.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-xl text-zinc-500">ယနေ့ booking မရှိပါ</p>
        </div>
      )}

      {/* Morning shift */}
      {(morning.length > 0 || list.length > 0) && (
        <section className="mb-8">
          <h2 className="mb-2 text-base font-bold border-l-4 border-amber-500 pl-3">
            မနက်ဆိုင်း &mdash; Morning (9:00 AM – 12:00 PM)
            <span className="ml-2 text-sm font-normal text-zinc-600">
              ({morning.length} booking{morning.length !== 1 ? 's' : ''})
            </span>
          </h2>
          <RowTable bookings={morning} />
        </section>
      )}

      {/* Afternoon shift */}
      {(noon.length > 0 || list.length > 0) && (
        <section className="mb-8">
          <h2 className="mb-2 text-base font-bold border-l-4 border-blue-500 pl-3">
            နေ့ဆိုင်း &mdash; Afternoon (2:00 PM – 5:00 PM)
            <span className="ml-2 text-sm font-normal text-zinc-600">
              ({noon.length} booking{noon.length !== 1 ? 's' : ''})
            </span>
          </h2>
          <RowTable bookings={noon} />
        </section>
      )}

      {/* Full day shift */}
      {fullDay.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-base font-bold border-l-4 border-violet-500 pl-3">
            တစ်နေ့တာ &mdash; Full Day (9:00 AM – 5:00 PM)
            <span className="ml-2 text-sm font-normal text-zinc-600">
              ({fullDay.length} booking{fullDay.length !== 1 ? 's' : ''})
            </span>
          </h2>
          <RowTable bookings={fullDay} />
        </section>
      )}

      {/* Other / unknown shifts */}
      {other.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-base font-bold border-l-4 border-zinc-400 pl-3">
            အခြား shift
            <span className="ml-2 text-sm font-normal text-zinc-600">
              ({other.length} booking{other.length !== 1 ? 's' : ''})
            </span>
          </h2>
          <RowTable bookings={other} />
        </section>
      )}

      {/* Summary footer */}
      {list.length > 0 && (
        <footer className="mt-10 border-t-2 border-black pt-4">
          <h3 className="mb-3 text-base font-bold">စုစုပေါင်း</h3>
          <table className="text-sm">
            <tbody>
              <tr>
                <td className="pr-8 py-0.5 font-medium">စုစုပေါင်း Bookings</td>
                <td className="font-bold">{list.length}</td>
              </tr>
              <tr>
                <td className="pr-8 py-0.5 font-medium">စုစုပေါင်း Revenue</td>
                <td className="font-bold">{formatMMK(totalRevenue)}</td>
              </tr>
              <tr>
                <td className="pr-8 py-0.5 font-medium text-green-700">ငွေပေးပြီး</td>
                <td className="font-bold text-green-700">{paidCount}</td>
              </tr>
              <tr>
                <td className="pr-8 py-0.5 font-medium text-red-700">ငွေ မရသေး</td>
                <td className="font-bold text-red-700">{pendingCount}</td>
              </tr>
              <tr>
                <td className="pr-8 py-0.5 font-medium">မနက်ဆိုင်း</td>
                <td>{morning.length}</td>
              </tr>
              <tr>
                <td className="pr-8 py-0.5 font-medium">နေ့ဆိုင်း</td>
                <td>{noon.length}</td>
              </tr>
              {fullDay.length > 0 && (
                <tr>
                  <td className="pr-8 py-0.5 font-medium">တစ်နေ့တာ</td>
                  <td>{fullDay.length}</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="mt-4 text-xs text-zinc-400 print:text-zinc-600">
            Printed: {today} · MyanAnts Operations
          </p>
        </footer>
      )}
    </div>
  )
}
