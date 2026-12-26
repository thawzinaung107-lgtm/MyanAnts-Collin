import { getBookingsList, getBookingsStats, getStatusCounts } from './actions'
import { BookingsClient } from './BookingsClient'
import type { BookingDateFilter } from './date-filters'

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string
    status?: string
    page?: string
    unpaid?: string
    date?: string
    needs_action?: string
  }>
}) {
  const sp = await searchParams
  const page = Number.parseInt(sp.page ?? '1', 10) || 1
  const unpaid = sp.unpaid === '1'
  const dateFilter: BookingDateFilter =
    sp.date === 'today' || sp.date === 'tomorrow' || sp.date === 'this_week'
      ? sp.date
      : 'all'
  const needsAction = sp.needs_action === '1'

  const [listResult, stats, statusCounts] = await Promise.all([
    getBookingsList({
      search: sp.search,
      status: sp.status,
      dateFilter,
      needsAction,
      page,
      unpaid,
    }),
    getBookingsStats(),
    getStatusCounts(),
  ])

  return (
    <div className="p-6">
      <BookingsClient
        initialRows={listResult.rows}
        total={listResult.total}
        stats={stats}
        statusCounts={statusCounts}
        needsActionCount={listResult.needsActionCount}
        initialSearch={sp.search ?? ''}
        initialStatus={sp.status ?? 'all'}
        initialDateFilter={dateFilter}
        initialNeedsAction={needsAction}
        initialPage={page}
        initialUnpaid={unpaid}
      />
    </div>
  )
}
