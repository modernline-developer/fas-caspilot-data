-- Issue #503: CSV import is idempotent. One funder per org per normalised name (trimmed, inner spaces collapsed, lower case), so re-importing
-- the same file updates rows instead of adding duplicates.
ALTER TABLE funder ADD COLUMN name_key text GENERATED ALWAYS AS (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) STORED;
CREATE UNIQUE INDEX funder_org_name_key_idx ON funder (org_id, name_key);
ALTER TABLE funder ADD CONSTRAINT funder_org_name_key_uniq UNIQUE USING INDEX funder_org_name_key_idx;
