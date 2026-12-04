# news-daily: repo export synced to the live n8n workflow; #42 deployed

- Deployed #42 to n8n.casepilot.io (George approved, 2026-12-04) through the n8n API. Only `onError: continueRegularOutput` was added to GDELT 1–5 in the live workflow. Schedule, credentials and `active: true` are unchanged, and the pre-change copy is kept outside the repo.
- The live workflow had a hotfix the repo didn't: `Retry GDELT n?` and `Collect GDELT responses` read `$json.data ?? $json.body` (n8n puts a text response under `data`), where the export had `$json.body`. Re-importing the repo file would have undone it. The export now matches live node-for-node (parameters and onError).
- Test: `lib/news/n8n-news-daily.test.ts` covers a `data` body (15 passed in lib/news).
