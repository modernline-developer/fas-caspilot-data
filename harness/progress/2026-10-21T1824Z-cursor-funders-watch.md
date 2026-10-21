# Funders & Donors 4/4: free daily website/RSS watch (issue #503)

- Migration 20261021192000_funder_updates.sql: `funder_updates` (org_id, funder_id, source_url, kind feed/page, content_hash, items jsonb, checked_at); RLS forced, same org-scoped pattern as the grants tables.
- lib/funders/watch.ts: per funder, the RSS/Atom feed if set, else the website. Polite: robots.txt honoured (fetched once per host), at most one content request per host per run, User-Agent names FAS Evidence, 10 s timeouts, 1 MB cap. Titles and links are hashed; a new hash is stored as a change.
- POST /api/ingest/funder-watch (bearer INGEST_TOKEN, service role, same as other ingest routes); n8n/funder-watch-daily.json added inactive. The home card shows the latest updates with link and date. Evidence: lib/funders/watch.test.ts (mocks only); tests/db/funder.test.ts.
