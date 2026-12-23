-- ops_tasks — manual follow-up tasks for ops team
-- RLS: Collin configures manually
CREATE TABLE ops_tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT NOT NULL,
  booking_id UUID,
  customer_id UUID,
  content TEXT,
  customer_phone TEXT,
  reason TEXT,
  status TEXT DEFAULT 'pending',
  completed_at TIMESTAMPTZ,
  completed_by UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_ops_tasks_status ON ops_tasks(status);
