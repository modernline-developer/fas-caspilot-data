# news-daily: GDELT rate-limit retry and failure alert (issue #503)

- Cause: execution 47 of the active news-daily workflow got GDELT's plain-text "Please limit requests to one every 5 seconds" (HTTP 429) on all 5 queries. Parse treated it as empty, so the run "succeeded" with 0 items and the ingest POST never ran.
- n8n/news-daily.json: each GDELT call returns the full response; a "Retry GDELT n?" IF sends a 429, plain-text or non-JSON answer to a 20 s "Backoff GDELT n" wait and back, up to 3 tries per query. "Collect GDELT responses" marks each topic ok or not and throws if all 5 failed; its error output POSTs the ingest-failure-alert webhook (alert-secret credential, as need-score-recompute does) and then "Fail the run" (Stop and Error), so the execution errors and ingest is skipped. Still inactive in the JSON.
- Combined OR query: not done. Every probe from this box (3 curl calls, 20-30 s apart, including a single-term query) got 429, so it couldn't be verified; the 5 separate queries stay.
- Evidence: lib/news/n8n-news-daily.test.ts (retry expression, backoff bounds, loop wiring, all-fail throw and alert path). No live webhook, ingest or database was touched.
