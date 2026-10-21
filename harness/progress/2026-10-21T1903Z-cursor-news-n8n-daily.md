# Home news from n8n 4: n8n/news-daily.json (issue #503 follow-up)

- `n8n/news-daily.json` (active: false): daily 12:00 UTC schedule → GDELT 1…5 (the lib/news `TOPICS` queries, text response, never-error) with a 6 s Wait between each → Code nodes collect, parse, apply the topic headline filters, drop incomplete rows, shape and wrap (≤ 200 items) → POST https://fas-evidence.vercel.app/api/ingest/news with the `httpHeaderAuth` credential "FAS ingest token". No secrets in the JSON; every line under 300 characters.
- Docs: docs/DATA_SOURCES.md "Home news (GDELT, daily via n8n)".
- Evidence: lib/news/n8n-news-daily.test.ts (inactive + daily, query/topic parity with `feedUrl`, ≥ 6 s waits in sequence, Code nodes executed on synthetic GDELT bodies and the output validated by the route's zod schema, credential and no inlined secret). No live n8n or GDELT calls.
