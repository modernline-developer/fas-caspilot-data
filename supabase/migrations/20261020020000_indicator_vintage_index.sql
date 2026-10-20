-- #406: public_indicator_latest_vintage was a hash aggregate plus a sort of every row (seq scan).
-- vintage_year is the same year key the F-209 view used (last 4-digit year in the vintage).
-- The index matches the view's DISTINCT ON order, so the plan is an index scan.
-- security_invoker stays on: public_indicator RLS still applies to the caller.
-- #407: fas-dev performance advisors on 2026-10-20 list no unindexed foreign keys.
-- The indexes in 20261017170000_f602b_db_performance.sql already cover those keys.
-- They show up as unused_index because the tables are quiet. Dropping them would
-- bring the unindexed-foreign-key lint back, so this migration does not drop them.

ALTER TABLE public.public_indicator
  ADD COLUMN vintage_year integer
  GENERATED ALWAYS AS (COALESCE(substring(vintage FROM '\d{4}(?!.*\d{4})')::integer, -1)) STORED;

CREATE INDEX public_indicator_source_vintage_year_idx
  ON public.public_indicator (source_id, vintage_year DESC, vintage DESC);

CREATE OR REPLACE VIEW public.public_indicator_latest_vintage
  WITH (security_invoker = true) AS
SELECT DISTINCT ON (source_id) source_id, vintage
FROM public.public_indicator
ORDER BY source_id, vintage_year DESC, vintage DESC;

COMMENT ON VIEW public.public_indicator_latest_vintage IS
  'F-209: newest vintage per source (year-aware), one row per source. #406: index scan on (source_id, vintage_year, vintage).';
