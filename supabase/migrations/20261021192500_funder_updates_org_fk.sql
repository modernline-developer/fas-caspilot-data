-- Issue #503 QA: a funder_updates row must belong to the same org as its funder. Composite FK (funder_id, org_id) -> funder (id, org_id).
ALTER TABLE funder_updates DROP CONSTRAINT funder_updates_funder_id_fkey;
ALTER TABLE funder_updates ADD CONSTRAINT funder_updates_funder_org_fkey FOREIGN KEY (funder_id, org_id) REFERENCES funder (id, org_id) ON DELETE CASCADE;
