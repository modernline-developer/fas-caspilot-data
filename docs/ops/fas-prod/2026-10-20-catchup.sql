-- fas-prod schema catch-up, prepared 2026-10-20 (UTC) by the Engineer session.
-- George runs this in the fas-prod SQL editor (ref jhgkqedyflfranngnodr) as ONE transaction, per runbook section 3 step 2.
-- Agents never run this; it is prepared text only (AGENTS.md golden rule 2, D-045).
--
-- 1. First check what fas-prod already has:
--      select version, name from supabase_migrations.schema_migrations order by version desc limit 5;
--    D-045 recorded 46 migrations on 2026-10-19. main now carries 48 files, plus one on PR #409 (merging today).
-- 2. Every block below is re-runnable (IF EXISTS / OR REPLACE / ON CONFLICT), so a version already present is harmless.
-- 3. Block B (org_settings_save) must go live TOGETHER with the app deploy that carries PR #409; the deployed app calls
--    the two-argument function. Until production Vercel points at fas-prod (runbook 3.5) this only matters once it does.

BEGIN;

-- ===== A. 20261019213000_drop_llm_quota.sql =====
-- D-003 amendment (Gemini only, 2026-10-18): the OpenRouter quota store (F-508a2, 20261016050000_f508a2_llm_quota.sql) has no caller left.
-- Forward-only: drop the function first (it writes the table), then the table and its policy.
DROP FUNCTION IF EXISTS public.llm_reserve(text, integer, integer, timestamptz);
DROP TABLE IF EXISTS public.llm_quota;
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261019213000', 'drop_llm_quota', ARRAY['-- applied from supabase/migrations/20261019213000_drop_llm_quota.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

-- ===== B. 20261019221000_f602_org_settings_save_service_only.sql (PR #409) =====
-- F-602 (advisor lint 0029): org_settings_save is SECURITY DEFINER and was executable by every signed-in user through
-- /rest/v1/rpc/org_settings_save. It is now callable by the service role only: the profile server action calls it with the
-- caller's auth user id, and the function reads that user's role and org from auth.users itself.
DROP FUNCTION IF EXISTS public.org_settings_save(jsonb);

CREATE OR REPLACE FUNCTION public.org_settings_save(actor uuid, patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  allowed text[] := ARRAY['is_501c3','sam_status','has_audited_financials','years_operating','annual_budget_usd','program_themes','populations_served','service_counties'];
  caller_role text;
  caller_org uuid;
  problem text;
  merged jsonb;
BEGIN
  SELECT u.raw_app_meta_data ->> 'role', CASE WHEN u.raw_app_meta_data ->> 'org_id' ~* '^[0-9a-f-]{36}$' THEN (u.raw_app_meta_data ->> 'org_id')::uuid END
    INTO caller_role, caller_org FROM auth.users u WHERE u.id = actor;
  IF caller_role IS NULL OR caller_role NOT IN ('admin', 'staff') OR caller_org IS NULL THEN
    RAISE EXCEPTION 'org_settings_save: forbidden' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(patch) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(patch) k WHERE k <> ALL (allowed)) THEN
    RAISE EXCEPTION 'org_settings_save: unknown setting' USING ERRCODE = '22023';
  END IF;
  problem := public.org_settings_patch_problem(patch);
  IF problem IS NOT NULL THEN RAISE EXCEPTION 'org_settings_save: invalid value for %', problem USING ERRCODE = '22023'; END IF;
  UPDATE public.org SET settings = (settings || patch) - coalesce((SELECT array_agg(key) FROM jsonb_each(patch) WHERE value = 'null'::jsonb), '{}'::text[])
    WHERE id = caller_org RETURNING settings INTO merged;
  IF merged IS NULL THEN RAISE EXCEPTION 'org_settings_save: forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.audit_log (org_id, actor, action, entity, entity_id, details)
    VALUES (caller_org, actor, 'org.settings.save', 'org', caller_org,
      jsonb_build_object('keys', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(patch) k)));
  RETURN merged;
END; $$;
REVOKE ALL ON FUNCTION public.org_settings_save(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.org_settings_save(uuid, jsonb) TO service_role;
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261019221000', 'f602_org_settings_save_service_only', ARRAY['-- applied from supabase/migrations/20261019221000_f602_org_settings_save_service_only.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

-- ===== C. 20261020020000_indicator_vintage_index.sql (PR #435, merged) =====
-- #406: public_indicator_latest_vintage was a hash aggregate plus a sort of every row (seq scan).
-- vintage_year is the same year key the F-209 view used (last 4-digit year in the vintage).
-- The index matches the view's DISTINCT ON order, so the plan is an index scan. security_invoker stays on.
ALTER TABLE public.public_indicator
  ADD COLUMN IF NOT EXISTS vintage_year integer
  GENERATED ALWAYS AS (COALESCE(substring(vintage FROM '\d{4}(?!.*\d{4})')::integer, -1)) STORED;

CREATE INDEX IF NOT EXISTS public_indicator_source_vintage_year_idx
  ON public.public_indicator (source_id, vintage_year DESC, vintage DESC);

CREATE OR REPLACE VIEW public.public_indicator_latest_vintage
  WITH (security_invoker = true) AS
SELECT DISTINCT ON (source_id) source_id, vintage
FROM public.public_indicator
ORDER BY source_id, vintage_year DESC, vintage DESC;

COMMENT ON VIEW public.public_indicator_latest_vintage IS
  'F-209: newest vintage per source (year-aware), one row per source. #406: index scan on (source_id, vintage_year, vintage).';
INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES ('20261020020000', 'indicator_vintage_index', ARRAY['-- applied from supabase/migrations/20261020020000_indicator_vintage_index.sql in the fas-prod SQL editor'])
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- After COMMIT, confirm:
--   select version from supabase_migrations.schema_migrations where version in ('20261019213000','20261019221000','20261020020000');
--   select count(*) from geo_county where state = 'UT';   -- expect 29 (runbook 3.3)
-- PR #420 (intake_rollback service-only, 20261020004000) is NOT in this file; a second bundle follows once it merges.
