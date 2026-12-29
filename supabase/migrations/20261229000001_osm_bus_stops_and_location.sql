CREATE TABLE IF NOT EXISTS public.bus_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  osm_id bigint UNIQUE,
  branch text NOT NULL CHECK (branch IN ('yangon', 'mandalay')),
  township text NOT NULL,
  name_my text NOT NULL,
  name_en text,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  is_featured boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'osm' CHECK (source IN ('osm', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.bus_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bus_stops FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS bus_stops_location_idx ON public.bus_stops (branch, township, is_active, is_featured DESC, sort_order ASC);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS bus_stop_id uuid REFERENCES public.bus_stops(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS bus_stop_name text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_lat double precision;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_lng double precision;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_source text CHECK (location_source IN ('pin_drop', 'bus_stop', 'text_only'));
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS default_bus_stop_id uuid REFERENCES public.bus_stops(id) ON DELETE SET NULL;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS default_lat double precision;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS default_lng double precision;
