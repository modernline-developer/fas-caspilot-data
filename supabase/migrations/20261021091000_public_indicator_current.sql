-- Need map, methodology, and packets keep one vintage per indicator code (NeedMapQuery.latest).
-- A county that does not have that vintage is absent, matching the in-memory filter.
-- The index matches DISTINCT ON (indicator_code) ORDER BY indicator_code, vintage_year, vintage.
-- security_invoker: public_indicator RLS still applies to the caller.

CREATE INDEX public_indicator_code_vintage_idx
  ON public.public_indicator (indicator_code, vintage_year DESC, vintage DESC);

CREATE VIEW public.public_indicator_current
  WITH (security_invoker = true) AS
SELECT p.source_id, p.indicator_code, p.geo_fips, p.value, p.moe, p.unit, p.vintage
FROM public.public_indicator p
JOIN (
  SELECT DISTINCT ON (indicator_code) indicator_code, vintage
  FROM public.public_indicator
  ORDER BY indicator_code, vintage_year DESC, vintage DESC
) latest ON latest.indicator_code = p.indicator_code AND latest.vintage = p.vintage
WHERE p.geo_fips LIKE '49%';

COMMENT ON VIEW public.public_indicator_current IS
  'Utah rows at the newest vintage of each indicator_code. A county missing that vintage is absent. security_invoker so public_indicator RLS applies.';
