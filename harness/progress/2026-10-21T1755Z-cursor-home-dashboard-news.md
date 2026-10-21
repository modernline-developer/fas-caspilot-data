# Home dashboard 2/3: news card (issue #503)

- "In the news" card on the staff/admin home from the free, keyless GDELT DOC 2.0 API (Google News RSS dropped: its terms are non-commercial). Five topic queries with grouped OR terms (`("family court" OR "juvenile court" OR custody) Utah`) plus a light per-topic headline filter.
- GDELT allows one request per 5 s, so topics run one after another 5.5 s apart. Cached server-side: Next `revalidate` 3 h plus an in-memory copy; a stale copy is served while a background refresh runs. Failures show the last good items or an empty state; never throws.
- Each item shows source domain, date and topic and links out; the card credits the GDELT Project. Evidence: lib/news/feed.test.ts.
- Follow-up: the news card streams behind Suspense (`NewsSlot`) with a "Loading news…" fallback, so the home page never waits for a cold GDELT cache. Evidence: lib/news/slot.test.tsx.
