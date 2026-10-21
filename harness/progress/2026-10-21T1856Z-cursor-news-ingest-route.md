# Home news from n8n 2: POST /api/ingest/news (issue #503 follow-up)

- `app/api/ingest/news/route.ts` + `lib/ingest/news-http.ts`: bearer INGEST_TOKEN (fail-closed, shared `SahieHttp.tokenOk`); zod body `{ items: [...] }` capped at 200 items, URL ≤ 2048 (http/https only, normalized with `new URL().href`), title ≤ 500, source ≤ 200, topic one of the lib/news topics, ISO published_at; strict objects. Duplicate URLs in a batch collapse to one row.
- Load goes through the shared `FoundationHistoryIngest.load` (ingest_run row, upsert `news_item` on url, run ok/error, `gdelt-news` last_success_at). Failures are logged redacted, alerted, and answered 500.
- Evidence: lib/ingest/news-http.test.ts (auth, normalization, 12 rejection cases, caps, empty day, failure alert, loader calls on a mocked client), role-guards public-route line. Mocks only.
- QA fix: 512 KB body limit. 413 when Content-Length is over it; the body is stream-read and capped at 512 KB (413 if exceeded, also with a missing or lying Content-Length) before JSON.parse. Tests in lib/ingest/news-http.test.ts.
