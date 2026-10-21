-- #477: AHRF values keep the original publisher and year. No new table.
-- public_indicator RLS stays deny-by-default. This file is idempotent.

ALTER TABLE public.public_indicator
  ADD COLUMN IF NOT EXISTS original_source text,
  ADD COLUMN IF NOT EXISTS source_year text;

COMMENT ON COLUMN public.public_indicator.original_source IS
  'Upstream publisher when HRSA republishes a value (AHRF). Null for sources loaded directly.';
COMMENT ON COLUMN public.public_indicator.source_year IS
  'Year or year range of original_source. Null when original_source is null.';

INSERT INTO source_registry (id, name, owner, url, license, commercial_ok, cadence, status)
VALUES (
  'a4770000-0000-4000-8000-000000000477',
  'hrsa-ahrf',
  'HRSA',
  'https://data.hrsa.gov/data/download?data=AHRF',
  'cite-hrsa',
  false,
  'annual',
  'active'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  owner = EXCLUDED.owner,
  url = EXCLUDED.url,
  license = EXCLUDED.license,
  commercial_ok = EXCLUDED.commercial_ok,
  cadence = EXCLUDED.cadence,
  status = EXCLUDED.status;
