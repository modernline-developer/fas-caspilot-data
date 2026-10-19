-- Org profile page (Refs F-503): admin and staff keep FAS's eligibility facts in org.settings. Forward-only; no new table, no policy change.
-- org_upd (F-102) stays admin-only, so staff cannot write the org row directly. Staff (and admins) save the profile only through
-- org_settings_save, which checks the caller's role and org itself, accepts only the profile keys, and writes one audit row per save.
-- SECURITY DEFINER so staff can write settings without UPDATE rights on org; a fixed search_path and schema-qualified names keep the
-- caller's path out of it. It touches only settings of the caller's own org; name, EIN, UEI and state stay admin-only.
-- The patch is merged into settings (unrelated keys stay); a JSON null removes its key ("not sure").
CREATE FUNCTION public.org_settings_save(patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  allowed text[] := ARRAY['is_501c3','sam_status','has_audited_financials','years_operating','annual_budget_usd','program_themes','populations_served','service_counties'];
  caller_org uuid := public.app_org_id();
  merged jsonb;
BEGIN
  IF public.app_role() NOT IN ('admin', 'staff') OR caller_org IS NULL THEN
    RAISE EXCEPTION 'org_settings_save: forbidden' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(patch) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(patch) k WHERE k <> ALL (allowed)) THEN
    RAISE EXCEPTION 'org_settings_save: unknown setting' USING ERRCODE = '22023';
  END IF;
  UPDATE public.org SET settings = (settings || patch) - coalesce((SELECT array_agg(key) FROM jsonb_each(patch) WHERE value = 'null'::jsonb), '{}'::text[])
    WHERE id = caller_org RETURNING settings INTO merged;
  IF merged IS NULL THEN RAISE EXCEPTION 'org_settings_save: forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.audit_log (org_id, actor, action, entity, entity_id, details)
    VALUES (caller_org, auth.uid(), 'org.settings.save', 'org', caller_org,
      jsonb_build_object('keys', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(patch) k)));
  RETURN merged;
END; $$;
REVOKE ALL ON FUNCTION public.org_settings_save(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.org_settings_save(jsonb) TO authenticated;
