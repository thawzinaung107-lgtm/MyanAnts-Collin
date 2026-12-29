import { supabaseAdmin } from '@/lib/supabase'
import { bookingArea } from '@/lib/location-prompt'

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Repeat these conditions on the write: a chat reply or another submission can
// consume the session while the customer still has the map open.
function active(sessionId: string) {
  return { conversation_state: 'collecting', is_bot_paused: false, 'collected_fields_json->>pin_session_id': sessionId }
}

export async function findLocationSession(sessionId: string) {
  if (!uuidPattern.test(sessionId)) return null
  const query = supabaseAdmin.from('service_requests')
    .select('id,source_channel,reply_channel_user_id,collected_fields_json,ai_reply_count,updated_at')
  const { data, error } = await query.match(active(sessionId)).is('booking_id', null).maybeSingle()
  if (error) throw new Error('Could not look up pin session')
  const fields = data?.collected_fields_json as Record<string, unknown> | undefined
  if (!data?.reply_channel_user_id || !['telegram', 'messenger'].includes(data?.source_channel) ||
      fields?.pin_session_id !== sessionId || typeof fields.pin_expires_at !== 'number' || fields.pin_expires_at <= Date.now() ||
      (data?.source_channel === 'messenger' && data?.ai_reply_count >= 20)) return null
  return { ...bookingArea(fields), fields, id: data?.id, channel: data?.source_channel,
    recipient: data?.reply_channel_user_id, updatedAt: data?.updated_at, count: data?.ai_reply_count ?? 0 }
}

export async function consumeLocationSession(session: NonNullable<Awaited<ReturnType<typeof findLocationSession>>>,
  sessionId: string, fields: Record<string, unknown>) {
  if (Number(session.fields.pin_expires_at) <= Date.now()) return false
  const query = supabaseAdmin.from('service_requests').update({ collected_fields_json: fields,
    updated_at: new Date().toISOString(), ai_reply_count: session.count + 1 })
    .eq('id', session.id).eq('updated_at', session.updatedAt)
  const { data, error } = await query.match(active(sessionId)).is('booking_id', null).select('id').maybeSingle()
  if (error) throw new Error('Could not save pin')
  return Boolean(data?.id)
}
