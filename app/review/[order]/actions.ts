'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { supabaseAdmin } from '@/lib/supabase'

export async function getBookingForReview(orderNumber: string) {
  const { data: booking, error: bookingError } = await supabaseAdmin
    .from('bookings')
    .select(`
      id,
      booking_number,
      status,
      assignments:booking_assignments(
        worker:workers(name)
      )
    `)
    .eq('booking_number', orderNumber)
    .maybeSingle()

  if (bookingError || !booking) return null

  const workerName =
    (booking?.assignments as Array<{ worker?: { name?: string | null } | null }>)?.[0]?.worker?.name ?? 'အကူ'

  const { data: existing } = await supabaseAdmin
    .from('feedback')
    .select('id')
    .eq('order_number', orderNumber)
    .maybeSingle()

  return {
    order_number: booking?.booking_number ?? orderNumber,
    worker_name: workerName,
    already_submitted: !!existing,
  }
}

export async function submitFeedback(formData: {
  order_number: string
  rating: number
  comment: string
  worker_name: string
  tags: string[]
}) {
  const hdrs = headers()
  const validTags = ['ဖော်ရွေမှု', 'အချိန်တိကျမှု', 'ကျွမ်းကျင်မှု', 'ရိုးသားမှု', 'တာဝန်သိမှု']
  const cleanTags = formData.tags.filter(t => validTags.includes(t))

  if (formData?.rating < 1 || formData?.rating > 5) {
    return { success: false, error: 'Invalid rating' }
  }

  const { data: booking } = await supabaseAdmin
    .from('bookings')
    .select('id')
    .eq('booking_number', formData?.order_number)
    .maybeSingle()

  if (!booking) {
    return { success: false, error: 'Order not found' }
  }

  const { error } = await supabaseAdmin.from('feedback').insert({
    order_number: formData?.order_number,
    rating: formData?.rating,
    comment: formData?.comment?.trim() || null,
    worker_name: formData?.worker_name,
    tags: cleanTags,
    ip_address: hdrs.get('x-forwarded-for') || null,
    user_agent: hdrs.get('user-agent') || null,
  })

  if (error) {
    if (error.code === '23505') {
      return { success: false, error: 'Already submitted' }
    }
    return { success: false, error: 'Submit failed' }
  }

  revalidatePath(`/review/${formData?.order_number}`)
  return { success: true }
}
