# Home news from n8n 3: news card reads news_item (issue #503 follow-up)

- `lib/news/feed.ts`: `loadNews` reads the newest 100 `news_item` rows (RLS: admin/staff/board_viewer), groups them by topic and merges round-robin, newest first, 8 items. Any error or no rows is the empty card; it never throws.
- Removed from the request path: the GDELT fetch, pacing, in-memory cache, revalidate and `parseGdelt`. `TOPICS`, `query` and `feedUrl` stay as the single source of the topic queries n8n runs.
- `NewsCard`: no "stale" state; footer says refreshed daily; empty state kept.
- Evidence: lib/news/feed.test.ts (query shape, no fetch, per-topic newest-first merge, empty on no rows / error / no client), lib/news/slot.test.tsx unchanged and green. Mocked client only.
