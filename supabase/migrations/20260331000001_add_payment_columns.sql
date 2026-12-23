-- Add payment tracking columns to bookings table
-- Required by PaymentConfirmCard (confirmPaymentAction)
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_channel     TEXT,
  ADD COLUMN IF NOT EXISTS payment_ref         TEXT,
  ADD COLUMN IF NOT EXISTS payment_confirmed_at TIMESTAMPTZ;
