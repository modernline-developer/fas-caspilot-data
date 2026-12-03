-- Index for the composite FK funder_updates_funder_org_fkey (funder_id, org_id) -> funder (id, org_id), added in 20261021192500.
-- Supabase lint 0001 (unindexed foreign key) and tests/db/perf-guard.test.ts require an index that starts with the FK columns.
-- Forward-only; idempotent.
CREATE INDEX IF NOT EXISTS funder_updates_funder_org_idx ON funder_updates (funder_id, org_id);
