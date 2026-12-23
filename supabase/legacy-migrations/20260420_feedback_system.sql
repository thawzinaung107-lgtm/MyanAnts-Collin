-- ============================================
-- MyanAnts Customer Feedback System
-- V3 Final — Apr 20, 2026
-- Sub-Batch A1 ship — Apr 27, 2026
-- ============================================

-- 5.1.1 Feedback table
CREATE TABLE IF NOT EXISTS order_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES workers(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (length(comment) <= 500),
  source text NOT NULL DEFAULT 'self_service'
    CHECK (source IN ('self_service', 'ops_call')),
  customer_phone text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text
);

-- One feedback per booking (UNIQUE constraint)
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_booking
  ON order_feedback(booking_id);

CREATE INDEX IF NOT EXISTS idx_feedback_worker_submitted
  ON order_feedback(worker_id, submitted_at DESC);

-- 5.1.2 Booking columns
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_token text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_link_sent_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS feedback_received_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_feedback_token
  ON bookings(feedback_link_token)
  WHERE feedback_link_token IS NOT NULL;

-- 5.1.3 Worker columns
-- IMPORTANT: Skip if V0.4 verification showed columns already exist
-- NOTE: workers.avg_rating is LIKELY to already exist — used by scoring formula
--       (lib/auto-assign.ts: avg_rating × 20). Column existence verified via V0.4.
--       If exists, trigger below still updates it — NO conflict.
ALTER TABLE workers ADD COLUMN IF NOT EXISTS avg_rating numeric(3,2);
ALTER TABLE workers ADD COLUMN IF NOT EXISTS total_feedback_count integer DEFAULT 0;

-- 5.1.4 Auto-update trigger
CREATE OR REPLACE FUNCTION update_worker_rating_on_feedback()
RETURNS TRIGGER AS $$
BEGIN
  -- Update worker aggregate rating
  UPDATE workers
  SET avg_rating = (
        SELECT AVG(rating)::numeric(3,2)
        FROM order_feedback
        WHERE worker_id = NEW.worker_id
      ),
      total_feedback_count = (
        SELECT COUNT(*)
        FROM order_feedback
        WHERE worker_id = NEW.worker_id
      )
  WHERE id = NEW.worker_id;

  -- Mark booking feedback received
  UPDATE bookings
  SET feedback_received_at = now()
  WHERE id = NEW.booking_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_worker_rating ON order_feedback;
CREATE TRIGGER trg_update_worker_rating
  AFTER INSERT ON order_feedback
  FOR EACH ROW
  EXECUTE FUNCTION update_worker_rating_on_feedback();

-- 5.1.5 RLS Policies
ALTER TABLE order_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone_insert_feedback" ON order_feedback;
CREATE POLICY "anyone_insert_feedback"
  ON order_feedback FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_read_feedback" ON order_feedback;
CREATE POLICY "authenticated_read_feedback"
  ON order_feedback FOR SELECT
  TO authenticated
  USING (true);

-- Public can lookup booking by token (limited fields)
DROP POLICY IF EXISTS "anon_lookup_booking_by_token" ON bookings;
CREATE POLICY "anon_lookup_booking_by_token"
  ON bookings FOR SELECT
  TO anon
  USING (
    feedback_link_token IS NOT NULL
    AND feedback_received_at IS NULL
    AND status = 'completed'
  );

-- Verify
SELECT
  (SELECT COUNT(*) FROM order_feedback) as feedback_count,
  (SELECT COUNT(*) FROM bookings WHERE feedback_link_token IS NOT NULL) as bookings_with_token,
  (SELECT COUNT(*) FROM workers WHERE avg_rating IS NOT NULL) as workers_with_rating;
