import { getFeedbackList, getFeedbackStats } from './actions'
import { FeedbackClient } from './FeedbackClient'

export default async function FeedbackPage() {
  const [feedbacks, stats] = await Promise.all([
    getFeedbackList(),
    getFeedbackStats(),
  ])

  return (
    <div className="p-6">
      <FeedbackClient initialFeedbacks={feedbacks} stats={stats} />
    </div>
  )
}
