// Re-export from canonical location — lib/instrumentation/log-event.ts
export {
  logRequestEvent,
  logStatusChange,
  logAiReply,
  logOpsReview,
  logHandoff,
  logDispatchBroadcast,
} from '@/lib/instrumentation/log-event'

export type {
  LogEventParams,
  LogEventResult,
  ActorType,
  RequestEventType,
  ServiceRequest,
  RequestEvent,
} from '@/lib/instrumentation/log-event'
