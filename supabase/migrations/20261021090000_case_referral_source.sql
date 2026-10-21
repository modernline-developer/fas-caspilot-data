-- Dashboard referral filter. Distinct values, not every case row.
-- security_invoker: case RLS still applies to the caller. Same grant style as the metric views.

CREATE VIEW public.case_referral_source
  WITH (security_invoker = true) AS
SELECT DISTINCT referral_source
FROM public."case"
WHERE referral_source IS NOT NULL AND btrim(referral_source) <> '';

COMMENT ON VIEW public.case_referral_source IS
  'Team dashboard referral filter: one row per non-empty case.referral_source. security_invoker so case RLS applies.';
