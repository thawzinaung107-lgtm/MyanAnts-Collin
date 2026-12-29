ALTER TABLE public.bus_stops
  DROP CONSTRAINT IF EXISTS bus_stops_source_check,
  ADD CONSTRAINT bus_stops_source_check CHECK (source IN ('osm', 'yrta', 'admin')),
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS route_count integer NOT NULL DEFAULT 0;

UPDATE public.bus_stops
SET external_id = 'osm:' || osm_id::text
WHERE source = 'osm' AND osm_id IS NOT NULL AND external_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bus_stops_external_id_key ON public.bus_stops (external_id);
