-- YELLOW ZONE DRAFT — DO NOT APPLY WITHOUT OWNER REVIEW.
-- Telegram booking creation needs a durable customer identity mapping.
-- This migration is intentionally draft-only; the agent must not run supabase db push.

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_telegram_chat_id
  ON public.customers (telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL;
