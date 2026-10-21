-- Issue #503 QA: a funder_updates row must belong to the same org as its funder. Composite FK (funder_id, org_id) -> funder (id, org_id).
-- Idempotent: safe to re-run.
ALTER TABLE funder_updates DROP CONSTRAINT IF EXISTS funder_updates_funder_id_fkey;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funder_updates_funder_org_fkey' AND conrelid = 'funder_updates'::regclass) THEN
    ALTER TABLE funder_updates ADD CONSTRAINT funder_updates_funder_org_fkey FOREIGN KEY (funder_id, org_id) REFERENCES funder (id, org_id) ON DELETE CASCADE;
  END IF;
END $$;
