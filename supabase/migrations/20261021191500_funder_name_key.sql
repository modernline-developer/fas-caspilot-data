-- Issue #503: one funder per org per normalised name (trimmed, inner spaces collapsed, lower case). The funders seed/load script upserts on
-- (org_id, name_key), so re-running it updates rows instead of adding duplicates. Kept from the closed #510; idempotent.
ALTER TABLE funder ADD COLUMN IF NOT EXISTS name_key text GENERATED ALWAYS AS (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) STORED;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funder_org_name_key_uniq' AND conrelid = 'funder'::regclass) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS funder_org_name_key_idx ON funder (org_id, name_key);
    ALTER TABLE funder ADD CONSTRAINT funder_org_name_key_uniq UNIQUE USING INDEX funder_org_name_key_idx;
  END IF;
END $$;
