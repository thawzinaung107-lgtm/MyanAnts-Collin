-- P0.3 SMS Hard Gate — Apr 20, 2026
-- Block booking.status transition to 'completed' if SMS incomplete
-- Also retroactively adds SMS columns to migration history (idempotent)

-- Part 1: Retroactive column hygiene (columns already exist in prod — this makes migration history canonical)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS worker_sms_sent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_sms_sent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS worker_sms_sent_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_sms_sent_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_gate_status TEXT NOT NULL DEFAULT 'pending';

-- Part 2: Hard gate trigger function
CREATE OR REPLACE FUNCTION enforce_sms_before_complete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Only enforce on transition TO 'completed' from a non-completed state
  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    IF NEW.worker_sms_sent IS NOT TRUE OR NEW.customer_sms_sent IS NOT TRUE THEN
      RAISE EXCEPTION 'SMS_GATE_BLOCKED: Cannot mark booking as completed. Both worker_sms_sent and customer_sms_sent must be true. Current: worker=%, customer=%', NEW.worker_sms_sent, NEW.customer_sms_sent
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Part 3: Trigger
DROP TRIGGER IF EXISTS trg_enforce_sms_before_complete ON bookings;
CREATE TRIGGER trg_enforce_sms_before_complete
  BEFORE UPDATE ON bookings
  FOR EACH ROW
  EXECUTE FUNCTION enforce_sms_before_complete();

COMMENT ON FUNCTION enforce_sms_before_complete IS 'P0.3: Blocks booking.status transition to completed if worker_sms_sent or customer_sms_sent is false';
