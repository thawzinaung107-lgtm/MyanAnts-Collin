CREATE TABLE IF NOT EXISTS public.kpi_settings (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  value_num NUMERIC NOT NULL,
  description TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.kpi_settings (key, label, value_num, description) VALUES
  ('weight_rating', 'Rating weight', 40, 'Weighted customer rating contribution'),
  ('weight_punctuality', 'Punctuality weight', 25, 'Weighted on-time contribution'),
  ('weight_completion', 'Completion weight', 20, 'Weighted completion and reliability contribution'),
  ('weight_complaint_free', 'Complaint-free weight', 15, 'Weighted complaint-free contribution'),
  ('late_penalty_points', 'Late penalty points', 5, 'Points removed per late shift'),
  ('no_show_penalty_points', 'No-show penalty points', 20, 'Points removed per no-show'),
  ('complaint_penalty_points', 'Complaint penalty points', 15, 'Points removed per valid complaint'),
  ('vip_eligible_min_score', 'VIP minimum score', 90, 'Minimum score for VIP eligibility'),
  ('vip_eligible_min_rating', 'VIP minimum rating', 4.7, 'Minimum average rating for VIP eligibility'),
  ('vip_eligible_min_jobs', 'VIP minimum jobs', 10, 'Minimum completed jobs for VIP eligibility'),
  ('warning_max_score', 'Warning maximum score', 65, 'Scores at or below this value receive a warning'),
  ('warning_max_no_shows', 'Warning maximum no-shows', 2, 'This count or higher receives a warning'),
  ('five_star_bonus_mmk', 'Five-star bonus MMK', 0, 'Bonus per five-star rating'),
  ('late_deduction_mmk', 'Late deduction MMK', 0, 'Deduction per late shift'),
  ('no_show_deduction_mmk', 'No-show deduction MMK', 0, 'Deduction per no-show')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.kpi_custom_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('completed_jobs','avg_rating','on_time_rate','complaints','no_shows','kpi_score','five_star_count')),
  operator TEXT NOT NULL CHECK (operator IN ('>=','<=','>','<','==')),
  threshold NUMERIC NOT NULL,
  adjustment_mmk INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.kpi_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_custom_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kpi_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.kpi_custom_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.kpi_settings TO authenticated;
GRANT SELECT ON public.kpi_custom_rules TO authenticated;
DROP POLICY IF EXISTS authenticated_kpi_settings_read ON public.kpi_settings;
DROP POLICY IF EXISTS authenticated_kpi_custom_rules_read ON public.kpi_custom_rules;
CREATE POLICY authenticated_kpi_settings_read ON public.kpi_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY authenticated_kpi_custom_rules_read ON public.kpi_custom_rules FOR SELECT TO authenticated USING (true);
