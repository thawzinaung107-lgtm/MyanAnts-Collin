import { supabaseAdmin } from './supabase'
import { logRequestEvent } from './logRequestEvent'

const MESSENGER_SEND_URL = 'https://graph.facebook.com/v19.0/me/messages'

export type SendCustomerMessageResult = {
  success: boolean
  channel: string
}

type ServiceRequestRow = {
  reply_channel?: string | null
  reply_channel_user_id?: string | null
  reply_window_expires_at?: string | null
}

export async function sendCustomerMessage(
  requestId: string,
  messageType: string,
  content: string
): Promise<SendCustomerMessageResult> {
  const { data: row } = await supabaseAdmin
    .from('service_requests')
    .select('reply_channel, reply_channel_user_id, reply_window_expires_at')
    .eq('id', requestId)
    .maybeSingle()

  const request = row as ServiceRequestRow | null

  if (
    !request ||
    request?.reply_channel !== 'messenger' ||
    request?.reply_channel_user_id == null
  ) {
    await logRequestEvent(supabaseAdmin, {
      request_id: requestId,
      event_type: 'customer_message_attempt',
      actor_type: 'system',
      source: 'auto_send',
      metadata: {
        message_type: messageType,
        channel_used: 'ops_task',
        reason: 'No messenger channel available',
      },
    }).catch((err) => console.error('[logRequestEvent] customer_message_attempt:', err))

    return { success: true, channel: 'ops_task' }
  }

  const windowOpen = request?.reply_window_expires_at
    ? new Date(String(request?.reply_window_expires_at)) > new Date()
    : false

  let channelUsed: string = 'ops_task'
  let messengerOk = false

  if (windowOpen) {
    channelUsed = 'messenger'
    const pageToken = (process.env.MESSENGER_PAGE_ACCESS_TOKEN ?? process.env.PAGE_ACCESS_TOKEN)?.trim()
    const recipientId = String(request?.reply_channel_user_id ?? '')

    if (pageToken) {
      try {
        const url = `${MESSENGER_SEND_URL}?access_token=${encodeURIComponent(pageToken)}`
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: recipientId },
            message: { text: content },
          }),
        })
        let body: Record<string, unknown> | null = null
        try {
          body = (await res.json()) as Record<string, unknown>
        } catch {
          body = null
        }
        const errObj = body?.error
        messengerOk = res.ok === true && (errObj === undefined || errObj === null)
      } catch {
        messengerOk = false
      }
    }
  } else {
    channelUsed = 'ops_task'
  }

  const messengerSendSucceeded = windowOpen && messengerOk

  await logRequestEvent(supabaseAdmin, {
    request_id: requestId,
    event_type: 'customer_message_attempt',
    actor_type: 'system',
    source: 'auto_send',
    metadata: {
      message_type: messageType,
      channel_used: channelUsed,
      window_status: windowOpen ? 'open' : 'closed',
      success: messengerSendSucceeded,
      ...(!windowOpen ? { reason: 'Messenger window closed' } : {}),
    },
  }).catch((err) => console.error('[logRequestEvent] customer_message_attempt:', err))

  if (!windowOpen) {
    return { success: true, channel: 'ops_task' }
  }

  return {
    success: messengerOk,
    channel: channelUsed,
  }
}
