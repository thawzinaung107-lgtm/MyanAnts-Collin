CREATE INDEX IF NOT EXISTS idx_services_service_type_id ON public.services (service_type_id);
CREATE INDEX IF NOT EXISTS idx_bookings_service_id ON public.bookings (service_id);
CREATE INDEX IF NOT EXISTS idx_bookings_package_id ON public.bookings (package_id);
CREATE INDEX IF NOT EXISTS idx_customer_packages_service_id ON public.customer_packages (service_id);
CREATE INDEX IF NOT EXISTS idx_booking_notes_booking_id ON public.booking_notes (booking_id);
CREATE INDEX IF NOT EXISTS idx_message_log_related_booking_id ON public.message_log (related_booking_id);
CREATE INDEX IF NOT EXISTS idx_package_workers_worker_id ON public.package_workers (worker_id);
CREATE INDEX IF NOT EXISTS idx_booking_addons_booking_id ON public.booking_addons (booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_addons_addon_id ON public.booking_addons (addon_id);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_id ON public.customer_addresses (customer_id);
CREATE INDEX IF NOT EXISTS idx_worker_complaints_booking_id ON public.worker_complaints (booking_id);
CREATE INDEX IF NOT EXISTS idx_worker_complaints_worker_id ON public.worker_complaints (worker_id);
CREATE INDEX IF NOT EXISTS idx_worker_feedback_booking_id ON public.worker_feedback (booking_id);
CREATE INDEX IF NOT EXISTS idx_worker_feedback_worker_id ON public.worker_feedback (worker_id);
CREATE INDEX IF NOT EXISTS idx_worker_shifts_booking_id ON public.worker_shifts (booking_id);
CREATE INDEX IF NOT EXISTS idx_worker_shifts_worker_id ON public.worker_shifts (worker_id);
CREATE INDEX IF NOT EXISTS idx_service_requests_booking_id ON public.service_requests (booking_id);
CREATE INDEX IF NOT EXISTS idx_service_requests_customer_id ON public.service_requests (customer_id);

CREATE TABLE IF NOT EXISTS public.booking_number_counters (
  date_key TEXT PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.booking_number_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_number_counters FROM PUBLIC, anon, authenticated;

INSERT INTO public.booking_number_counters (date_key, last_seq)
SELECT substring(booking_number FROM 4 FOR 8), MAX(split_part(booking_number, '-', 3)::integer)
FROM public.bookings
WHERE booking_number ~ '^MA-[0-9]{8}-[0-9]+$'
GROUP BY substring(booking_number FROM 4 FOR 8)
ON CONFLICT (date_key) DO UPDATE
SET last_seq = GREATEST(public.booking_number_counters.last_seq, EXCLUDED.last_seq),
    updated_at = NOW();

CREATE OR REPLACE FUNCTION public.next_booking_number(p_date DATE) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_ds TEXT := to_char(p_date, 'YYYYMMDD');
  v_seq INTEGER;
BEGIN
  INSERT INTO public.booking_number_counters (date_key, last_seq, updated_at)
  VALUES (v_ds, 1, NOW())
  ON CONFLICT (date_key) DO UPDATE
  SET last_seq = public.booking_number_counters.last_seq + 1, updated_at = NOW()
  RETURNING last_seq INTO v_seq;

  RETURN 'MA-' || v_ds || '-' || lpad(v_seq::TEXT, GREATEST(3, length(v_seq::TEXT)), '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_booking_number(DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_booking_number(DATE) TO service_role;
