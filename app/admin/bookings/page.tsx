import { getBookingsList, getBookingsStats, getStatusCounts } from './actions'
import { BookingsClient } from './BookingsClient'

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; page?: string; unpaid?: string }>
}) {
  const sp = await searchParams
  const page = Number.parseInt(sp.page ?? '1', 10) || 1
  const unpaid = sp.unpaid === '1'

  const [listResult, stats, statusCounts] = await Promise.all([
    getBookingsList({
      search: sp.search,
      status: sp.status,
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
        initialSearch={sp.search ?? ''}
        initialStatus={sp.status ?? 'all'}
        initialPage={page}
        initialUnpaid={unpaid}
      />
    </div>
  )
}
