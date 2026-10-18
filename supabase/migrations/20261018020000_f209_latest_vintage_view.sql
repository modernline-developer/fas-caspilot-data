-- F-209 fix (QA audit 2026-10-18): one small read for each source's newest vintage, so the data-freshness page and the
-- dashboard widget never page through public_indicator (PostgREST max_rows = 1000) or text-sort vintages across sources
-- (`FY2026` > `2024` as text). Year-aware key: the last 4-digit year in the vintage (`FY2023` → 2023, `2019-2023` → 2023),
-- then the text; it matches NeedMapQuery.newer in lib/need-map/query.ts.
-- WITH (security_invoker = true): public_indicator's RLS applies to the caller, so no extra policies or grants
-- (same as the F-304 views; rls_guard_violations() rejects any other public view).

CREATE VIEW public_indicator_latest_vintage WITH (security_invoker = true) AS
SELECT DISTINCT ON (v.source_id) v.source_id, v.vintage
FROM (SELECT source_id, vintage FROM public.public_indicator GROUP BY source_id, vintage) v
ORDER BY v.source_id, COALESCE(substring(v.vintage FROM '\d{4}(?!.*\d{4})')::int, -1) DESC, v.vintage DESC;

COMMENT ON VIEW public_indicator_latest_vintage IS 'F-209: newest vintage per source (year-aware), one row per source.';
