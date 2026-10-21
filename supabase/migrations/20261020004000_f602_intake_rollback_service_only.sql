-- F-602 (advisor lint 0029): intake_rollback is SECURITY DEFINER and was executable by every signed-in user through
-- /rest/v1/rpc/intake_rollback. It is now callable by the service role only: /api/intake/rollback calls it with the
-- caller's auth user id, and the function reads that user's role and org from auth.users itself (the database stays the
-- authority; nothing the browser sends can name another org). Same checks, errors and audit row as 20261014031200.
-- Forward-only: the old one-argument function is dropped, so the app deploy and this migration go out together
-- (apply to fas-dev before or with the merge; the app calls the two-argument form). Re-runnable: IF EXISTS / OR REPLACE.
-- Rollback (if ever needed): re-apply intake_rollback(uuid) and its grants from 20261014031200_*.sql and redeploy the app
-- commit before this PR; then DROP FUNCTION IF EXISTS public.intake_rollback(uuid, uuid). No data changes.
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
