-- RED ZONE DRAFT — review before applying.
-- Adds Telegram to the message_log channel constraint. This migration is intentionally
-- not applied by the agent.

ALTER TABLE public.message_log
  DROP CONSTRAINT IF EXISTS message_log_channel_check;

ALTER TABLE public.message_log
  ADD CONSTRAINT message_log_channel_check
  CHECK (channel IN ('messenger', 'viber', 'telegram', 'sms'));
