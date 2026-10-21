# Funders & Donors 4/4: free daily website/RSS watch (issue #503)

- Migration 20261021192000_funder_updates.sql: `funder_updates` (org_id, funder_id, source_url, kind feed/page, content_hash, items jsonb, checked_at); RLS forced, same org-scoped pattern as the grants tables.
- lib/funders/watch.ts: per funder, the RSS/Atom feed if set, else the website. Polite: robots.txt honoured (fetched once per host), at most one content request per host per run, User-Agent names FAS Evidence, 10 s timeouts, 1 MB cap. Titles and links are hashed; a new hash is stored as a change.
- POST /api/ingest/funder-watch (bearer INGEST_TOKEN, service role, same as other ingest routes); n8n/funder-watch-daily.json added inactive. The home card shows the latest updates with link and date. Evidence: lib/funders/watch.test.ts (mocks only); tests/db/funder.test.ts.
- QA follow-up: the SSRF-safe fetch helper (manual redirects, public-DNS check, streaming 1 MB cap, DNS pinning) moved to its own PR, `cursor/funders-safe-fetch`, which this PR now stacks on (D-012 split). Here: the watch run loop uses it with undici's fetch, so every request is pinned to the checked address.
- Run limits: a 429 records its Retry-After; each run fetches at most 40 hosts within a 240 s budget, and the start rotates daily. Tests moved to lib/funders/watch.test.ts.
- Composite FK (funder_id, org_id) → funder(id, org_id) on funder_updates (migration 20261021192500), plus a DB test.
- QA follow-up: idempotent funder_updates migrations (IF NOT EXISTS, guarded FK via DO block, DROP POLICY IF EXISTS); robots.txt 5xx/network error = disallow, 4xx = allow (RFC 9309); safe-fetch closes per-hop Agent and blocks SIIT ::ffff:0:a.b.c.d, fec0::/10, TEST-NET-1/2/3 (edits lib/funders/safe-fetch.ts from #516).
