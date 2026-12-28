ALTER TABLE public.order_feedback ALTER COLUMN worker_id DROP NOT NULL;
ALTER TABLE public.order_feedback DROP CONSTRAINT IF EXISTS order_feedback_source_check;
ALTER TABLE public.order_feedback ADD CONSTRAINT order_feedback_source_check
  CHECK (source IN ('self_service', 'ops_call', 'telegram', 'messenger'));

-- Keep the low-rating alert in the same transaction as the feedback insert.
CREATE OR REPLACE FUNCTION public.create_quick_rate_task()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source IN ('telegram', 'messenger') AND NEW.rating <= 3 THEN
    INSERT INTO public.ops_tasks (type, booking_id, customer_id, customer_phone, content, reason, status)
    SELECT 'low_rating_followup', b.id, b.customer_id, c.phone,
      'Booking #' || b.booking_number || ' — Customer rated ' || NEW.rating || '★ via ' || NEW.source || ' (ချက်ချင်း ဆက်သွယ်စစ်ဆေးရန်)',
      'Low quick-rate feedback (' || NEW.rating || '★)', 'pending'
    FROM public.bookings b LEFT JOIN public.customers c ON c.id = b.customer_id
    WHERE b.id = NEW.booking_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_create_quick_rate_task
  AFTER INSERT ON public.order_feedback
  FOR EACH ROW EXECUTE FUNCTION public.create_quick_rate_task();
