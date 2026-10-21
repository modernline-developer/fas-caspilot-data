-- F-602 (advisor lint 0029): org_settings_save is SECURITY DEFINER and was executable by every signed-in user through
-- /rest/v1/rpc/org_settings_save. It is now callable by the service role only: the profile server action calls it with the
-- caller's auth user id, and the function reads that user's role and org from auth.users itself (the database stays the
-- authority; nothing the browser sends can name another org). Same allowlist, value checks and audit row as 20261019023000.
-- Forward-only: the old one-argument function is dropped, so the app deploy and this migration go out together
-- (apply to fas-dev before or with the merge; the app calls the two-argument form). Re-runnable: IF EXISTS / OR REPLACE.
-- Rollback (if ever needed): re-apply the one-argument function from 20261019023000_*.sql and redeploy the app
-- commit before this PR; then DROP FUNCTION IF EXISTS public.org_settings_save(uuid, jsonb). No data changes.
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
