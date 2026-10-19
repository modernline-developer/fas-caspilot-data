## 2026-10-19 05:18 (UTC) — Claude Code (cloud, Engineer) — F-201 Slack primary alert path (Refs F-201)
George, 2026-10-19: "start on the nightly audit and slack alerts". Closes the QA sweep gaps on main 59dfea9 (AC2 Slack path, 15-minute window, AC4 rejection).

Did:
- `n8n/ingest-failure-alert.json`: Webhook → GitHub issue → new "Format Slack alert" (Set) → "Post Slack alert" (HTTP) nodes. URL is `={{ $env.SLACK_ALERT_WEBHOOK_URL }}` (no literal hook); message has source, error (Slack-escaped), run id, time and the issue's `html_url`. GitHub node `onError: continueRegularOutput` so Slack still posts if GitHub fails. Slack node: 10 s timeout, 3 tries, 5 s apart. Export stays `active: false` (D-014).
- `IngestAlert.notify`: n8n call aborts after `WEBHOOK_TIMEOUT_MS` (10 s) and falls back to the GitHub issue, so a hung n8n cannot hold the alert.
- Tests: `packages/ingest/ingest-alert-slack.test.ts` (wiring, no literal hooks in any export, message content via evaluating the n8n expression, push-only trigger path, retry budget, hung-webhook fallback, alert-secret credential shared by every caller). Updated node-type list in `ingest-alert.test.ts`.
- `.env.example` and `harness/NIGHTLY_AUDIT.md` name `SLACK_ALERT_WEBHOOK_URL` (n8n-side).

Honest limits:
- 15 minutes: proven pieces are push-only (ingest route awaits the webhook before its 500; workflow has one webhook trigger, no schedule/wait), bounded app timeout, bounded Slack retries. Ingest schedules themselves are not the alert path. Live latency is not tested (needs real n8n/Slack).
- AC4: rejection is enforced only by the n8n Webhook node's Header Auth, not app code. No unit test can run n8n; the live 401/403 check is the nightly audit's unauthenticated probe (`checkIngestAlerts`, already tested in `scripts/nightly-audit.test.mjs`).
- Dedup: neither path dedups per streak today (one issue per failed run); Slack matches the issue 1:1.

Left (George / ops after QA PASS):
- Create a Slack incoming webhook for the alert channel; set `SLACK_ALERT_WEBHOOK_URL` in n8n's environment (and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` if env access is blocked); import the JSON and activate.
