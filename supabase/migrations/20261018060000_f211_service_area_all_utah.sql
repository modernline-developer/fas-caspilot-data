-- F-211 (DS-06a2 follow-up), D-043: George, 2026-10-18: "we want to serve all of utah". FAS serves all 29 Utah counties, so the
-- service-county list is every Utah row in geo_county (F-604 puts all 29 in every environment). Forward-only and idempotent;
-- the 5-county synthetic placeholder rows simply stay. The table's columns (fips, added_at) and its RLS are unchanged.
INSERT INTO public.fas_service_county (fips)
SELECT fips FROM public.geo_county WHERE state = 'UT'
ON CONFLICT (fips) DO NOTHING;
