## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — F-201: ingest failure alerts by email instead of Slack (Refs F-201)
George, 2026-10-19: "i want it to alert me on email not slack". Recorded as D-047.

Did:
- `n8n/ingest-failure-alert.json`: the Slack nodes (#376 format + HTTP post, #379 failure marker) are replaced by `Format email alert` (Set; strips line breaks from the source so the subject cannot carry headers) → `Send alert email` (n8n Send Email v2.1, SMTP credential `FAS alert SMTP`, to `$env.ALERT_EMAIL_TO`, from `$env.ALERT_EMAIL_FROM`, plain text, 3 tries 5 s apart, error output) → `Mark email failure on issue` (issue edit: `Delivered-by: email-failed`, labels `ingest-alert` + `email-failed`). Webhook, GitHub issue node and app fallback unchanged; still `active: false`. No address in the repo.
- Tests: `packages/ingest/ingest-alert-slack.test.ts` → `ingest-alert-email.test.ts` (wiring, env-only addresses, no Slack node left, failure marker body/labels, subject/text content and line-break stripping, worst-case retries under 15 min with nodemailer's 2-minute SMTP connect timeout, no literal address in the alert export). `ingest-alert.test.ts` node-type list. Four email tests fail on the old workflow.
- `.env.example`: `SLACK_ALERT_WEBHOOK_URL` → `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM` (n8n-side). `harness/NIGHTLY_AUDIT.md` ingest-alerts section. `harness/DECISIONS.md` D-047.

Left (George/ops, D-014): on n8n.casepilot.io create the SMTP credential `FAS alert SMTP` (Gmail: smtp.gmail.com, 465, SSL, app password), set `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM` (and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` if needed), import and activate the workflow, send one synthetic failure and confirm the email plus a `Delivered-by: n8n` issue arrive within 15 minutes. Noted, not changed: `n8n/grants-digest-weekly.json` (F-505) has a literal recipient address committed.
Decisions: D-047.
