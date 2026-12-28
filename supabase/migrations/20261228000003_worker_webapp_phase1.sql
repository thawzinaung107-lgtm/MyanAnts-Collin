CREATE TABLE IF NOT EXISTS public.worker_credentials (
  worker_id UUID PRIMARY KEY REFERENCES public.workers(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.worker_credentials ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.worker_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.worker_credentials TO service_role;
