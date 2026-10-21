-- Home-page news (issue #503 follow-up): n8n loads GDELT stories daily through POST /api/ingest/news; the news card reads this table.
-- Topics are global (not org-specific), so there is no org_id: read like source_registry (admin, staff, board_viewer); writes are service role only.
-- Retention: stories older than 90 days may be deleted (DELETE FROM news_item WHERE published_at < now() - interval '90 days'); the card shows the latest per topic.
-- This file is idempotent.
CREATE TABLE IF NOT EXISTS news_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL UNIQUE CHECK (url ~ '^https?://' AND length(url) <= 2048),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 500),
  source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 200),
  topic text NOT NULL CHECK (length(btrim(topic)) BETWEEN 1 AND 100),
  published_at timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  ingest_run_id uuid REFERENCES ingest_run(id) ON DELETE SET NULL);
COMMENT ON COLUMN news_item.url IS 'Normalized with new URL(url).href by the ingest route; the upsert key.';
CREATE INDEX IF NOT EXISTS news_item_topic_published_idx ON news_item (topic, published_at DESC);
CREATE INDEX IF NOT EXISTS news_item_ingest_run_id_idx ON news_item (ingest_run_id);

ALTER TABLE news_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_item FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS news_item_sel ON news_item;
CREATE POLICY news_item_sel ON news_item FOR SELECT TO authenticated USING ((select app_role()) IN ('admin','staff','board_viewer'));

INSERT INTO source_registry (id, name, owner, url, license, commercial_ok, cadence, status)
VALUES ('a5050000-0000-4000-8000-000000000505', 'gdelt-news', 'GDELT Project', 'https://api.gdeltproject.org/api/v2/doc/doc', 'cite-gdelt', true, 'daily', 'active')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, owner = EXCLUDED.owner, url = EXCLUDED.url, license = EXCLUDED.license,
  commercial_ok = EXCLUDED.commercial_ok, cadence = EXCLUDED.cadence, status = EXCLUDED.status;
