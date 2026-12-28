CREATE TABLE IF NOT EXISTS public.followup_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  post_service_enabled BOOLEAN NOT NULL DEFAULT true,
  post_service_delay_hours NUMERIC(5,2) NOT NULL DEFAULT 2 CHECK (post_service_delay_hours >= 0 AND post_service_delay_hours <= 168),
  post_service_template TEXT NOT NULL DEFAULT 'မင်္ဂလာပါ {{customer_name}} ရှင် 🌸 MyanAnts {{service_name}} ဝန်ဆောင်မှု အဆင်ပြေရဲ့လားရှင်? အကြံပြုချက်လေးရှိရင် ပြောပြပေးလို့ရပါတယ်နော်။ {{review_url}}',
  dormant_enabled BOOLEAN NOT NULL DEFAULT true,
  dormant_inactivity_days INTEGER NOT NULL DEFAULT 30 CHECK (dormant_inactivity_days >= 1 AND dormant_inactivity_days <= 365),
  dormant_frequency_days INTEGER NOT NULL DEFAULT 30 CHECK (dormant_frequency_days >= 1 AND dormant_frequency_days <= 365),
  dormant_max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (dormant_max_attempts >= 1 AND dormant_max_attempts <= 20),
  dormant_daily_cap INTEGER NOT NULL DEFAULT 30 CHECK (dormant_daily_cap >= 1 AND dormant_daily_cap <= 500),
  dormant_template TEXT NOT NULL DEFAULT 'မင်္ဂလာပါ {{customer_name}} ရှင် 🌸 MyanAnts ဝန်ဆောင်မှု မသုံးဖြစ်တာ {{days_since_last}} ရက်လောက်ရှိပြီမို့ သတိတရ နှုတ်ဆက်လိုက်တာပါရှင်။ အိမ်သန့်ရှင်းရေး ထပ်လိုအပ်ရင် အချိန်မရွေး booking တင်လို့ရပါတယ်နော်။',
  quiet_hours_start INTEGER NOT NULL DEFAULT 21 CHECK (quiet_hours_start >= 0 AND quiet_hours_start <= 23),
  quiet_hours_end INTEGER NOT NULL DEFAULT 8 CHECK (quiet_hours_end >= 0 AND quiet_hours_end <= 23),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.followup_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.followup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  followup_type TEXT NOT NULL CHECK (followup_type IN ('post_service', 'dormant')),
  channel_used TEXT NOT NULL CHECK (channel_used IN ('telegram', 'messenger', 'ops_task')),
  status TEXT NOT NULL CHECK (status IN ('sent', 'queued_ops', 'skipped', 'failed')),
  attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  message_preview TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_followup_logs_customer_id ON public.followup_logs (customer_id);
CREATE INDEX IF NOT EXISTS idx_followup_logs_booking_id ON public.followup_logs (booking_id);
CREATE INDEX IF NOT EXISTS idx_followup_logs_type_sent_at ON public.followup_logs (followup_type, sent_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_followup_logs_post_service_unique ON public.followup_logs (booking_id, followup_type)
  WHERE booking_id IS NOT NULL AND followup_type = 'post_service' AND status IN ('sent', 'queued_ops');

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS marketing_opt_out BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.followup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followup_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.followup_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.followup_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.followup_settings TO authenticated;
GRANT SELECT ON public.followup_logs TO authenticated;
DROP POLICY IF EXISTS authenticated_followup_settings_read ON public.followup_settings;
DROP POLICY IF EXISTS authenticated_followup_logs_read ON public.followup_logs;
CREATE POLICY authenticated_followup_settings_read ON public.followup_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY authenticated_followup_logs_read ON public.followup_logs FOR SELECT TO authenticated USING (true);
