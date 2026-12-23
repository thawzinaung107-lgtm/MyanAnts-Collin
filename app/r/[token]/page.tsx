import { supabaseAdmin } from '@/lib/supabase'
import { isValidTokenFormat } from '@/lib/feedback-token'
import FeedbackForm from './FeedbackForm'
import { 
  InvalidTokenState, 
  AlreadySubmittedState, 
  BookingNotCompleteState 
} from './StatePages'

export const dynamic = 'force-dynamic'

interface Props {
  params: { token: string }
}

export default async function FeedbackPage({ params }: Props) {
  const { token } = params
  
  // Format validation
  if (!isValidTokenFormat(token)) {
    return <InvalidTokenState />
  }
  
  // Lookup booking
  const { data: booking, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      id, booking_number, status, service_date, shift,
      feedback_link_token, feedback_received_at,
      assignments:booking_assignments(is_lead, worker:workers(name))
    `)
    .eq('feedback_link_token', token)
    .maybeSingle()
  
  if (error || !booking) return <InvalidTokenState />
  if (booking.status !== 'completed') return <BookingNotCompleteState />
  if (booking.feedback_received_at) return <AlreadySubmittedState />
  
  const lead = (booking.assignments as any[])?.find(a => a.is_lead === true)
  const workerName = lead?.worker?.name ?? 'အကူ'
  
  return (
    <FeedbackForm
      token={token}
      bookingNumber={booking.booking_number}
      serviceDate={booking.service_date}
      shift={booking.shift}
      workerName={workerName}
    />
  )
}
