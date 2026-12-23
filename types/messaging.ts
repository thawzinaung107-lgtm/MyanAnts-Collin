export type MessageType =
  | 'booking_confirmed'
  | 'worker_assigned'
  | 'payment_reminder'

export interface SendMessageParams {
  booking_id?: string | null
  customer_id?: string | null
  message_type: MessageType
  content: string
}

export interface SendMessageResult {
  success: boolean
  channel: 'messenger' | 'ops_task'
  error?: string
}

export interface OpsTask {
  id: string
  type: string
  booking_id: string | null
  customer_id: string | null
  content: string | null
  customer_phone: string | null
  reason: string | null
  status: string
  completed_at: string | null
  completed_by: string | null
  created_at: string
}
