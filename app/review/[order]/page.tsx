import { notFound } from 'next/navigation'
import { FeedbackForm } from './FeedbackForm'
import { getBookingForReview } from './actions'

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ order: string }>
}) {
  const { order } = await params
  const booking = await getBookingForReview(order)

  if (!booking) {
    notFound()
  }

  return (
    <main className="min-h-screen bg-white px-4 py-8 font-sans">
      <div className="max-w-md mx-auto">
        <header className="text-center mb-8">
          <h1 className="text-xl font-bold">မြန်အံ့ · Since 2017</h1>
          <div className="text-sm text-gray-400 mt-1">
            ━━━━━━━━━━━━
          </div>
          <p className="mt-4 text-sm text-gray-600">
            Order #{booking.order_number}
          </p>
        </header>

        <FeedbackForm
          orderNumber={booking.order_number}
          workerName={booking.worker_name}
          alreadySubmitted={booking.already_submitted}
        />

        <footer className="mt-12 text-center text-xs text-gray-400">
          မြန်အံ့ - Elevate Your Living
        </footer>
      </div>
    </main>
  )
}
