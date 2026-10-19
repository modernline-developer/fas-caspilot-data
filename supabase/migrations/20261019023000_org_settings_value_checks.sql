-- Org profile (Refs F-503): org_settings_save also checks each value, so a direct RPC call cannot store what the form would refuse.
-- lib/grants/profile-form.ts stays the full check (and the friendly messages); this is the database backstop, like the
-- org_knowledge CHECKs (F-508b). Forward-only: replaces the function body from 20261019003000; grants are unchanged.
-- The error names the key only, never the value (PRIVACY_AND_COMPLIANCE.md).

-- NULL when the patch is fine; otherwise the first key whose value is refused. A JSON null is always fine (it removes the key).
CREATE FUNCTION public.org_settings_patch_problem(patch jsonb) RETURNS text
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  k text; v jsonb; item jsonb;
  -- JS \s, spelled out so the database locale cannot widen it (see the line checks below)
  sp constant text := '\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
BEGIN
  FOR k, v IN SELECT key, value FROM jsonb_each(patch) LOOP
    CONTINUE WHEN v = 'null'::jsonb;
    IF k IN ('is_501c3', 'has_audited_financials') THEN
      IF jsonb_typeof(v) <> 'boolean' THEN RETURN k; END IF;
    ELSIF k = 'sam_status' THEN
      IF jsonb_typeof(v) <> 'string' OR v #>> '{}' NOT IN ('active', 'expired') THEN RETURN k; END IF;
    ELSIF k IN ('years_operating', 'annual_budget_usd') THEN
      IF jsonb_typeof(v) <> 'number' OR v::numeric <> trunc(v::numeric) OR v::numeric < 0
        OR v::numeric > (('{"years_operating": 200, "annual_budget_usd": 1000000000}'::jsonb) ->> k)::numeric THEN RETURN k; END IF;
    ELSIF k IN ('program_themes', 'populations_served', 'service_counties') THEN
      IF jsonb_typeof(v) <> 'array' OR jsonb_array_length(v) > (('{"program_themes": 30, "populations_served": 30, "service_counties": 29}'::jsonb) ->> k)::int THEN RETURN k; END IF;
      FOR item IN SELECT jsonb_array_elements(v) LOOP
        IF jsonb_typeof(item) <> 'string' THEN RETURN k; END IF;
        IF k = 'service_counties' THEN
          IF NOT EXISTS (SELECT 1 FROM public.geo_county g WHERE g.fips = item #>> '{}' AND g.state = 'UT') THEN RETURN k; END IF;
        -- 1 to 80 characters, not blank (Unicode spaces included), and no SSN, email or phone shape, as lib/knowledge/guard.ts
        -- refuses them. Word edges and whitespace are spelled out to match JS \b and \s: Postgres \m treats "é" as a word
        -- character, and its locale-dependent \s also matches U+001C to U+001F and U+0085, which the form keeps.
        ELSIF length(item #>> '{}') NOT BETWEEN 1 AND 80
          OR item #>> '{}' ~ ('^[' || sp || ']*$')
          OR item #>> '{}' ~* '(^|[^0-9a-z_])([0-9]{3}[- ][0-9]{2}[- ][0-9]{4}|ssn)($|[^0-9a-z_])'
          OR item #>> '{}' ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
          OR item #>> '{}' ~ ('(\([0-9]{3}\)[' || sp || ']?|(^|[^0-9A-Za-z_])[0-9]{3}[' || sp || '.-])[0-9]{3}[' || sp || '.-][0-9]{4}($|[^0-9A-Za-z_])') THEN RETURN k; END IF;
      END LOOP;
    END IF;
  END LOOP;
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.org_settings_patch_problem(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.org_settings_save(patch jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  allowed text[] := ARRAY['is_501c3','sam_status','has_audited_financials','years_operating','annual_budget_usd','program_themes','populations_served','service_counties'];
  caller_org uuid := public.app_org_id();
  problem text;
  merged jsonb;
BEGIN
  IF public.app_role() NOT IN ('admin', 'staff') OR caller_org IS NULL THEN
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
    VALUES (caller_org, auth.uid(), 'org.settings.save', 'org', caller_org,
      jsonb_build_object('keys', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(patch) k)));
  RETURN merged;
END; $$;
