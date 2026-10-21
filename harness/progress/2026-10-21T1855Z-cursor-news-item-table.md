# Home news from n8n 1: news_item table (issue #503 follow-up)

- Migration `20261021200000_news_item.sql`: `news_item` (url unique, normalized by the ingest route; title, source, topic, published_at, fetched_at, ingest_run_id). Global topics, so no org_id; read by admin/staff/board_viewer like source_registry, no client write policies. Registers the `gdelt-news` source (daily). Idempotent (IF NOT EXISTS, DROP POLICY IF EXISTS, ON CONFLICT). Retention note in the header: 90 days.
- Evidence: tests/db/news-item.test.ts (upsert on url, checks, RLS per role), rls.test.ts ROLE_TESTS entry. `pnpm test:db` not run here (no Docker).
