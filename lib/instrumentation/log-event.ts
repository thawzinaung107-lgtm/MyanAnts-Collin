import { SupabaseClient } from '@supabase/supabase-js'
import type { LogEventParams, LogEventResult, ActorType } from '@/types/instrumentation'

export type { LogEventParams, LogEventResult, ActorType }
export type { RequestEventType, ServiceRequest, RequestEvent } from '@/types/instrumentation'

/**
 * Insert a row into request_events. Failures are caught and returned
 * as { success: false } so a logging failure never crashes the caller.
 */
export async function logRequestEvent(
  supabase: SupabaseClient,
  params: LogEventParams
): Promise<LogEventResult> {
  try {
    const { data, error } = await supabase
      .from('request_events')
      .insert({
        request_id:  params?.request_id,
        event_type:  params?.event_type,
        from_state:  params?.from_state ?? null,
        to_state:    params?.to_state ?? null,
        actor_type:  params?.actor_type,
        actor_id:    params?.actor_id ?? null,
        source:      params?.source ?? null,
        reason_code: params?.reason_code ?? null,
        metadata:    params?.metadata ?? {},
      })
      .select('id')
      .single()

    if (error) {
      console.error('[logRequestEvent] Insert failed:', error?.message)
      return { success: false, error: error?.message }
    }

    return { success: true, event_id: data?.id }
  } catch (err: unknown) {
    const message = err instanceof Error ? err?.message : 'Unknown error'
    console.error('[logRequestEvent] Exception:', message)
    return { success: false, error: message }
  }
}

/** Log a status change on a service_request */
export async function logStatusChange(
  supabase: SupabaseClient,
  request_id: string,
  from_state: string,
  to_state: string,
  actor_type: ActorType,
  source?: string,
  metadata?: Record<string, unknown>
): Promise<LogEventResult> {
  return logRequestEvent(supabase, {
    request_id,
    event_type: 'status_changed',
    from_state,
    to_state,
    actor_type,
    source,
    metadata,
  })
}

/** Log an AI reply event (tracks turn count) */
export async function logAiReply(
  supabase: SupabaseClient,
  request_id: string,
  metadata: {
    intent?: string
    reply_text?: string
    turn_number?: number
    model?: string
    [key: string]: unknown
  }
): Promise<LogEventResult> {
  return logRequestEvent(supabase, {
    request_id,
    event_type: 'ai_reply',
    actor_type: 'ai',
    source: 'webhook',
    metadata,
  })
}

/** Log ops review action */
export async function logOpsReview(
  supabase: SupabaseClient,
  request_id: string,
  action: 'ops_approve' | 'ops_reject' | 'ops_need_info' | 'ops_edit',
  ops_user_id: string,
  metadata?: Record<string, unknown>
): Promise<LogEventResult> {
  return logRequestEvent(supabase, {
    request_id,
    event_type: action,
    actor_type: 'ops',
    actor_id: ops_user_id,
    source: 'dashboard',
    metadata,
  })
}

/** Log handoff event */
export async function logHandoff(
  supabase: SupabaseClient,
  request_id: string,
  reason_code: string,
  metadata?: Record<string, unknown>
): Promise<LogEventResult> {
  return logRequestEvent(supabase, {
    request_id,
    event_type: 'handoff',
    from_state: 'collecting',
    to_state: 'handed_off',
    actor_type: 'ai',
    source: 'webhook',
    reason_code,
    metadata,
  })
}

/** Log dispatch broadcast to partner group */
export async function logDispatchBroadcast(
  supabase: SupabaseClient,
  request_id: string,
  metadata: {
    batch_id: string
    partner_count: number
    channel: string
    group_name?: string
    [key: string]: unknown
  }
): Promise<LogEventResult> {
  return logRequestEvent(supabase, {
    request_id,
    event_type: 'dispatch_broadcast',
    actor_type: 'system',
    source: 'auto_assign',
    metadata,
  })
}
