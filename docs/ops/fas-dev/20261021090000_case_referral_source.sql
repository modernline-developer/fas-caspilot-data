-- fas-dev only. Not applied yet (migration list remote column was empty on 2026-10-21).
-- Canonical definition, which local reset and the unit test read:
--   supabase/migrations/20261021090000_case_referral_source.sql
-- Do not run this on fas-prod. It joins the prod folder only after fas-dev has it.
-- Re-runnable.

CREATE OR REPLACE VIEW public.case_referral_source
  WITH (security_invoker = true) AS
SELECT DISTINCT referral_source
FROM public."case"
WHERE referral_source IS NOT NULL AND btrim(referral_source) <> '';

COMMENT ON VIEW public.case_referral_source IS
  'Team dashboard referral filter: one row per non-empty case.referral_source. security_invoker so case RLS applies.';

INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261021090000', 'case_referral_source', ARRAY['-- applied from supabase/migrations/20261021090000_case_referral_source.sql'])
ON CONFLICT (version) DO NOTHING;

NOTIFY pgrst, 'reload schema';
