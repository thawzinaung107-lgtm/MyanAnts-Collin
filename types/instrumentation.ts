// Type definitions for the instrumentation (event logging) system

export type RequestEventType =
  | 'created'
  | 'status_changed'
  | 'status_change'
  | 'assigned'
  | 'completed'
  | 'payment_confirmed'
  | 'ai_customer_reply'
  | 'customer_message_attempt'
  | 'handoff'
  | 'request_created'
  | 'conversation_state_change'
  | 'ai_reply'
  | 'ai_extraction'
  | 'validation_pass'
  | 'validation_fail'
  | 'auto_processed'
  | 'draft_created'
  | 'ops_review'
  | 'ops_edit'
  | 'ops_approve'
  | 'ops_reject'
  | 'ops_need_info'
  | 'media_received'
  | 'max_turns_reached'
  | 'window_expired'
  | 'duplicate_detected'
  | 'assignment_triggered'
  | 'assignment_completed'
  | 'dispatch_broadcast'
  | 'dispatch_response'
  | 'dispatch_assigned'
  | 'dispatch_override'
  | 'customer_notified'
  | 'bot_paused'
  | 'bot_resumed'
  | 'closed'

export type ActorType = 'system' | 'ai' | 'ops' | 'customer' | 'partner'

export interface ServiceRequest {
  id: string
  source: string
  source_channel: string | null
  service_type: string | null
  township: string | null
  raw_message: string | null
  status: string
  reply_channel: string | null
  reply_channel_user_id: string | null
  reply_window_expires_at: string | null
  fallback_phone: string | null
  auto_process_tier: string | null
  review_status: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  original_extracted_json: Record<string, unknown> | null
  final_extracted_json: Record<string, unknown> | null
  edit_delta_json: Record<string, unknown> | null
  conversation_state: string
  collected_fields_json: Record<string, unknown>
  handoff_reason: string | null
  ai_reply_count: number
  last_ai_reply_at: string | null
  is_bot_paused: boolean
  created_at: string
  updated_at: string
}

export interface RequestEvent {
  id: string
  request_id: string
  event_type: RequestEventType
  from_state: string | null
  to_state: string | null
  actor_type: ActorType
  actor_id: string | null
  source: string | null
  reason_code: string | null
  metadata: Record<string, unknown> | null
  created_at: string
}

export interface LogEventParams {
  request_id: string
  event_type: RequestEventType
  from_state?: string | null
  to_state?: string | null
  actor_type: ActorType
  actor_id?: string | null
  source?: string | null
  reason_code?: string | null
  metadata?: Record<string, unknown> | null
}

export interface LogEventResult {
  success: boolean
  event_id?: string
  error?: string
}
