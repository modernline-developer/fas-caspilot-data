-- Issue #503: daily watch of each funder's public website or RSS/Atom feed. One row per detected change (new content hash), written by the
-- service-role ingest route; staff and admin read their own org's rows. Same RLS pattern as the grants tables.
CREATE TABLE IF NOT EXISTS funder_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES org(id),
  funder_id uuid NOT NULL REFERENCES funder(id) ON DELETE CASCADE,
  source_url text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('feed','page')),
  content_hash text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (funder_id, content_hash),
  UNIQUE (id, org_id));
CREATE INDEX IF NOT EXISTS funder_updates_org_id_idx ON funder_updates (org_id);
CREATE INDEX IF NOT EXISTS funder_updates_funder_checked_idx ON funder_updates (funder_id, checked_at DESC);
ALTER TABLE funder_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE funder_updates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS funder_updates_sel ON funder_updates;
CREATE POLICY funder_updates_sel ON funder_updates FOR SELECT TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_updates_ins ON funder_updates;
CREATE POLICY funder_updates_ins ON funder_updates FOR INSERT TO authenticated WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_updates_upd ON funder_updates;
CREATE POLICY funder_updates_upd ON funder_updates FOR UPDATE TO authenticated
  USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'))
  WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_updates_del ON funder_updates;
CREATE POLICY funder_updates_del ON funder_updates FOR DELETE TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) = 'admin');
