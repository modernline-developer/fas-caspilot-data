-- fas-prod schema catch-up, prepared 2026-10-21 (UTC).
-- George runs this in the fas-prod SQL editor (ref jhgkqedyflfranngnodr) as ONE transaction.
-- Agents never run this (AGENTS.md golden rule 2, D-045).
--
-- Run docs/ops/fas-prod/2026-10-20-catchup.sql first. Block D needs vintage_year from that file.
-- These four versions are already on fas-dev. 20261021090000 is not here: it is not on fas-dev yet
-- (docs/ops/fas-dev/20261021090000_case_referral_source.sql).
-- Re-runnable: IF NOT EXISTS / OR REPLACE / ON CONFLICT.

BEGIN;

-- ===== A. 20261020004000_f602_intake_rollback_service_only.sql =====
DROP FUNCTION IF EXISTS public.intake_rollback(uuid);

CREATE OR REPLACE FUNCTION public.intake_rollback(actor uuid, batch_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  caller_role text;
  caller_org uuid;
  b public.upload_batch%ROWTYPE;
  t text;
  n integer;
BEGIN
  SELECT u.raw_app_meta_data ->> 'role', CASE WHEN u.raw_app_meta_data ->> 'org_id' ~* '^[0-9a-f-]{36}$' THEN (u.raw_app_meta_data ->> 'org_id')::uuid END
    INTO caller_role, caller_org FROM auth.users u WHERE u.id = actor;
  IF caller_role IS NULL OR caller_role NOT IN ('admin', 'staff') OR caller_org IS NULL THEN
    RAISE EXCEPTION 'intake_rollback: forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO b FROM public.upload_batch WHERE id = batch_id AND org_id = caller_org;
  t := public.intake_table(b.entity);
  IF b.id IS NULL OR t IS NULL THEN RAISE EXCEPTION 'intake_rollback: not_found' USING ERRCODE = 'P0002'; END IF;
  IF b.status <> 'committed' THEN RAISE EXCEPTION 'intake_rollback: already rolled back' USING ERRCODE = '55000'; END IF;
  EXECUTE format('DELETE FROM public.%I WHERE upload_batch_id = $1 AND org_id = $2', t) USING b.id, b.org_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.upload_batch SET status = 'rolled_back' WHERE id = b.id AND org_id = b.org_id;
  INSERT INTO public.audit_log (org_id, actor, action, entity, entity_id, details)
    VALUES (b.org_id, actor, 'intake.rollback', t, b.id, jsonb_build_object('entity', b.entity, 'rows', n));
  RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.intake_rollback(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intake_rollback(uuid, uuid) TO service_role;
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261020004000', 'f602_intake_rollback_service_only', ARRAY['-- applied from supabase/migrations/20261020004000_f602_intake_rollback_service_only.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

-- ===== B. 20261020203000_m4_episodes_anchor_date_index.sql =====
CREATE INDEX IF NOT EXISTS delivery_episode_anchor_date_idx
  ON public.delivery_episode ((COALESCE(last_session_date, first_session_date)));
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261020203000', 'm4_episodes_anchor_date_index', ARRAY['-- applied from supabase/migrations/20261020203000_m4_episodes_anchor_date_index.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

-- ===== C. 20261021020000_hrsa_ahrf_source.sql =====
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
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261021020000', 'hrsa_ahrf_source', ARRAY['-- applied from supabase/migrations/20261021020000_hrsa_ahrf_source.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

-- ===== D. 20261021091000_public_indicator_current.sql =====
-- Needs vintage_year from 2026-10-20-catchup.sql.
CREATE INDEX IF NOT EXISTS public_indicator_code_vintage_idx
  ON public.public_indicator (indicator_code, vintage_year DESC, vintage DESC);

CREATE OR REPLACE VIEW public.public_indicator_current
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
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261021091000', 'public_indicator_current', ARRAY['-- applied from supabase/migrations/20261021091000_public_indicator_current.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- After COMMIT, confirm four rows:
--   select version from supabase_migrations.schema_migrations
--   where version in ('20261020004000','20261020203000','20261021020000','20261021091000')
--   order by version;
