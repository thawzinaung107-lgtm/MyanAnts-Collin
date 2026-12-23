import { supabaseAdmin } from '@/lib/supabase'
import type { SendMessageParams, SendMessageResult } from '@/types/messaging'

const MESSENGER_SEND_URL = 'https://graph.facebook.com/v19.0/me/messages'

/**
 * sendCustomerMessage — sends a message to a customer via Messenger
 * if the 24-hour window is open, otherwise creates an ops_task for
 * manual follow-up.
 *
 * Accepts either booking_id (looks up customer via bookings→customers)
 * or customer_id directly.
 */
export async function sendCustomerMessage(
  params: SendMessageParams
): Promise<SendMessageResult> {
  const { booking_id, customer_id: directCustomerId, message_type, content } = params

  // 1. Resolve customer record
  let customer: {
    id: string
    phone: string | null
    messenger_psid: string | null
  } | null = null

  if (booking_id) {
    const { data: booking, error: bErr } = await supabaseAdmin
      .from('bookings')
      .select('customer_id')
      .eq('id', booking_id)
      .maybeSingle()

    if (bErr) {
      console.error('[sendCustomerMessage] booking lookup failed:', bErr?.message)
      return { success: false, channel: 'ops_task', error: bErr?.message }
    }

    const resolvedCustomerId = booking?.customer_id
    if (resolvedCustomerId) {
      const { data: cust, error: cErr } = await supabaseAdmin
        .from('customers')
        .select('id, phone, messenger_psid')
        .eq('id', resolvedCustomerId)
        .maybeSingle()

      if (cErr) {
        console.error('[sendCustomerMessage] customer lookup failed:', cErr?.message)
      }
      customer = cust ?? null
    }
  } else if (directCustomerId) {
    const { data: cust, error: cErr } = await supabaseAdmin
      .from('customers')
      .select('id, phone, messenger_psid')
      .eq('id', directCustomerId)
      .maybeSingle()

    if (cErr) {
      console.error('[sendCustomerMessage] customer lookup failed:', cErr?.message)
    }
    customer = cust ?? null
  }

  if (!customer) {
    return await createOpsTask({
      type: message_type,
      booking_id: booking_id ?? null,
      customer_id: directCustomerId ?? null,
      content,
      customer_phone: null,
      reason: 'Customer not found',
    })
  }

  const psid = customer?.messenger_psid

  // 2. No PSID → ops task
  if (!psid) {
    return await createOpsTask({
      type: message_type,
      booking_id: booking_id ?? null,
      customer_id: customer?.id ?? null,
      content,
      customer_phone: customer?.phone ?? null,
      reason: 'No messenger PSID',
    })
  }

  // 3. Check 24hr window: latest inbound external_message from this PSID
  const windowOpen = await checkMessengerWindow(psid)

  if (!windowOpen) {
    return await createOpsTask({
      type: message_type,
      booking_id: booking_id ?? null,
      customer_id: customer?.id ?? null,
      content,
      customer_phone: customer?.phone ?? null,
      reason: 'Messenger 24hr window closed',
    })
  }

  // 4. Window OPEN + PSID exists → attempt Messenger Send API
  // TODO: Implement actual Messenger Send API call
  // For now, always fall through to ops_task creation
  //
  // When implemented, the call would be:
  //   const token = process.env.MESSENGER_PAGE_ACCESS_TOKEN
  //   POST to MESSENGER_SEND_URL with:
  //     { recipient: { id: psid }, message: { text: content }, messaging_type: 'RESPONSE' }
  //   Then save outbound record to external_messages
  //   Return { success: true, channel: 'messenger' }
  void MESSENGER_SEND_URL

  return await createOpsTask({
    type: message_type,
    booking_id: booking_id ?? null,
    customer_id: customer?.id ?? null,
    content,
    customer_phone: customer?.phone ?? null,
    reason: 'Messenger Send API not yet implemented',
  })
}

/**
 * Check if the Messenger 24hr window is open for a given PSID.
 * Looks for the latest inbound message in external_messages within the last 24 hours.
 */
async function checkMessengerWindow(psid: string): Promise<boolean> {
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const { data, error } = await supabaseAdmin
    .from('external_messages')
    .select('id')
    .eq('sender_handle', psid)
    .eq('direction', 'inbound')
    .eq('channel', 'messenger')
    .gte('received_at', twentyFourHoursAgo)
    .order('received_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('[checkMessengerWindow] query failed:', error?.message)
    return false
  }

  return data !== null
}

/**
 * Create an ops_task record for manual follow-up.
 */
async function createOpsTask(task: {
  type: string
  booking_id: string | null
  customer_id: string | null
  content: string
  customer_phone: string | null
  reason: string
}): Promise<SendMessageResult> {
  const { error } = await supabaseAdmin
    .from('ops_tasks')
    .insert({
      type: task.type,
      booking_id: task.booking_id,
      customer_id: task.customer_id,
      content: task.content,
      customer_phone: task.customer_phone,
      reason: task.reason,
      status: 'pending',
    })

  if (error) {
    console.error('[createOpsTask] insert failed:', error?.message)
    return { success: false, channel: 'ops_task', error: error?.message }
  }

  return { success: true, channel: 'ops_task' }
}
