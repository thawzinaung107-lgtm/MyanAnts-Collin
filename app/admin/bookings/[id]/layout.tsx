import type { Metadata } from 'next'
import { supabaseAdmin } from '@/lib/supabase'

export async function generateMetadata({
  params,
}: {
  params: { id: string }
}): Promise<Metadata> {
  const { id } = params
  const { data: booking } = await supabaseAdmin
    .from('bookings')
    .select('booking_number')
    .eq('id', id)
    .maybeSingle()

  return {
    title: booking?.booking_number ?? 'Booking',
  }
}

export default function BookingDetailLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
