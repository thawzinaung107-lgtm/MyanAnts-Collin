-- RLS: Collin configures manually
-- Instrumentation tables for event logging foundation
-- DO NOT RUN — included in PR for Collin to review and execute manually

CREATE TABLE service_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  source TEXT NOT NULL,
  source_channel TEXT,
  service_type TEXT,
  township TEXT,
  raw_message TEXT,
  status TEXT DEFAULT 'new',
  reply_channel TEXT,
  reply_channel_user_id TEXT,
  reply_window_expires_at TIMESTAMPTZ,
  fallback_phone TEXT,
  auto_process_tier TEXT,
  review_status TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  original_extracted_json JSONB,
  final_extracted_json JSONB,
  edit_delta_json JSONB,
  conversation_state TEXT DEFAULT 'new',
  collected_fields_json JSONB DEFAULT '{}',
  handoff_reason TEXT,
  ai_reply_count INTEGER DEFAULT 0,
  last_ai_reply_at TIMESTAMPTZ,
  is_bot_paused BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE request_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  request_id UUID REFERENCES service_requests(id),
  event_type TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  source TEXT,
  reason_code TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_request_events_request_id ON request_events(request_id);
CREATE INDEX idx_service_requests_status ON service_requests(status);
CREATE INDEX idx_service_requests_source ON service_requests(source);
