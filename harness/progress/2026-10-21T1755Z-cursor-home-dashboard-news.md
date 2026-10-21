# Home dashboard 2/3: news card (issue #503)

- New "In the news" card on the staff/admin home: five keyless Google News RSS search feeds (family courts, high-conflict custody, court-referred therapy, family advocacy, mental health), fetched server-side with `next.revalidate` of 3 hours and an 8 s timeout.
- Each item shows source, date and topic and links out to the story. A failed feed is skipped; if all fail, the last good items in memory are shown as stale, else an empty state. No API key needed.
- Evidence: lib/news/feed.test.ts (parsing, dedupe, revalidate, empty and stale fallback). Next: PR 3 grants and foundations cards.
