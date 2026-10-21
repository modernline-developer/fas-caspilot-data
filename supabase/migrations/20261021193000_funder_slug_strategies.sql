-- Issue #503: funder detail pages at /staff/funders/<slug>, and funder_strategies (per-funder, or general when funder_id is null).
ALTER TABLE funder ADD COLUMN slug text;
CREATE OR REPLACE FUNCTION funder_set_slug() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.slug IS NULL THEN
    NEW.slug := coalesce(nullif(left(btrim(regexp_replace(lower(NEW.name), '[^a-z0-9]+', '-', 'g'), '-'), 80), ''), 'funder') || '-' || left(NEW.id::text, 8);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER funder_slug BEFORE INSERT ON funder FOR EACH ROW EXECUTE FUNCTION funder_set_slug();
UPDATE funder SET slug = coalesce(nullif(left(btrim(regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'), '-'), 80), ''), 'funder') || '-' || left(id::text, 8) WHERE slug IS NULL;
ALTER TABLE funder ALTER COLUMN slug SET NOT NULL;
ALTER TABLE funder ADD CONSTRAINT funder_slug_format CHECK (slug ~ '^[a-z0-9-]{1,100}$');
CREATE UNIQUE INDEX funder_org_slug_idx ON funder (org_id, slug);

CREATE TABLE funder_strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES org(id),
  funder_id uuid,
  summary text CHECK (length(summary) <= 2000),
  sections jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sections) = 'array'),
  source_doc text CHECK (length(source_doc) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id));
-- Composite FK: a strategy's funder must be in the same org (MATCH SIMPLE: a general strategy with funder_id NULL is not checked).
ALTER TABLE funder_strategies ADD CONSTRAINT funder_strategies_funder_org_fkey FOREIGN KEY (funder_id, org_id) REFERENCES funder (id, org_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX funder_strategies_funder_idx ON funder_strategies (org_id, funder_id) WHERE funder_id IS NOT NULL;
CREATE UNIQUE INDEX funder_strategies_general_idx ON funder_strategies (org_id) WHERE funder_id IS NULL;
ALTER TABLE funder_strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE funder_strategies FORCE ROW LEVEL SECURITY;
CREATE POLICY funder_strategies_sel ON funder_strategies FOR SELECT TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
CREATE POLICY funder_strategies_ins ON funder_strategies FOR INSERT TO authenticated WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
CREATE POLICY funder_strategies_upd ON funder_strategies FOR UPDATE TO authenticated
  USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'))
  WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
CREATE POLICY funder_strategies_del ON funder_strategies FOR DELETE TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) = 'admin');
