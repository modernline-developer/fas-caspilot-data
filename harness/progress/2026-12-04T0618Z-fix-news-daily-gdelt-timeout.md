# news-daily: a GDELT timeout retries instead of failing the run

- n8n execution history (read-only, 2026-12-04): news-daily ended in `error` on 10 of the last 14 days. The last one (2026-12-03 12:00) stopped at node `GDELT 1` with "The connection was aborted, perhaps the server is offline" (ECONNABORTED, after the 20 s timeout).
- Cause: `neverError: true` turns HTTP error statuses into items, but a network timeout throws before any response exists. So the run stopped before `Retry GDELT n?` (#524's backoff) could act.
- Fix: `onError: "continueRegularOutput"` on GDELT 1–5. A timeout becomes an item without `statusCode`, which the existing retry IF already treats as retryable (20 s backoff, at most 3 tries). Then the run moves on to the next query, and `Any GDELT answer?` still fails the run and alerts when every query fails.
- Test: `lib/news/n8n-news-daily.test.ts` checks onError on all five nodes and that an ECONNABORTED item retries.
- Deploy: re-import `n8n/news-daily.json` on n8n.casepilot.io after merge (keep it active there).
