-- Security Phase 1 forward migration.
-- Create only; do not apply without separate operator confirmation.

DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated';
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.payment_settings') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = 'payment_settings'
     ) THEN
    EXECUTE 'CREATE POLICY dev_admin ON public.payment_settings
      FOR ALL TO authenticated
      USING (true)
      WITH CHECK (true)';
  END IF;
END
$$;
