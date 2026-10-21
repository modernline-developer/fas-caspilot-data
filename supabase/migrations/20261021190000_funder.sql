-- Issue #503: Funders & Donors, FAS's own records of people and organisations that give or might give. No seed rows; synthetic data only in tests.
CREATE TABLE IF NOT EXISTS funder (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES org(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  type text NOT NULL CHECK (type IN ('individual','family','business','foundation')),
  contact text CHECK (length(contact) <= 300),
  status text NOT NULL DEFAULT 'prospect' CHECK (status IN ('prospect','asked','pledged','given')),
  last_gift_amount numeric CHECK (last_gift_amount >= 0),
  last_gift_date date,
  notes text CHECK (length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id));
CREATE INDEX IF NOT EXISTS funder_org_id_idx ON funder (org_id);

-- Same pattern as match_result / strategy_draft / pipeline_status: org-scoped, admin or staff; only admin deletes.
ALTER TABLE funder ENABLE ROW LEVEL SECURITY;
ALTER TABLE funder FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS funder_sel ON funder;
CREATE POLICY funder_sel ON funder FOR SELECT TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_ins ON funder;
CREATE POLICY funder_ins ON funder FOR INSERT TO authenticated WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_upd ON funder;
CREATE POLICY funder_upd ON funder FOR UPDATE TO authenticated
  USING (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'))
  WITH CHECK (org_id = (select app_org_id()) AND (select app_role()) IN ('admin','staff'));
DROP POLICY IF EXISTS funder_del ON funder;
CREATE POLICY funder_del ON funder FOR DELETE TO authenticated USING (org_id = (select app_org_id()) AND (select app_role()) = 'admin');
