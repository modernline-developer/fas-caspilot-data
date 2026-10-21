-- Issue #503: fields the funders seed JSON carries. funder.source (where the record came from), and per-strategy rank and recommended_action.
-- Idempotent: safe to re-run.
ALTER TABLE funder ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE funder_strategies ADD COLUMN IF NOT EXISTS rank integer, ADD COLUMN IF NOT EXISTS recommended_action text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funder_source_len' AND conrelid = 'funder'::regclass) THEN
    ALTER TABLE funder ADD CONSTRAINT funder_source_len CHECK (length(source) <= 300);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'funder_strategies_rank_action' AND conrelid = 'funder_strategies'::regclass) THEN
    ALTER TABLE funder_strategies ADD CONSTRAINT funder_strategies_rank_action CHECK (rank BETWEEN 0 AND 10000 AND length(recommended_action) <= 2000);
  END IF;
END $$;
