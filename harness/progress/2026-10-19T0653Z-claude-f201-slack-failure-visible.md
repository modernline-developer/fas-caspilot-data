## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — F-201: a failed Slack post is visible to the nightly audit (Refs F-201)
Follow-up from QA of #376 (observation 1): the alert webhook answers on receipt (`responseMode: onReceived`), so the app counts an alert as delivered even when n8n's Slack post then fails every retry, and the issue already said `Delivered-by: n8n`, so the nightly audit stayed GREEN.

Did:
- `n8n/ingest-failure-alert.json`: `Post Slack alert` gets `onError: continueErrorOutput`; its error output runs a new GitHub node `Mark Slack failure on issue` (issue edit on `$('Open GitHub issue').item.json.number`) that rewrites the last body line to `Delivered-by: slack-failed` and sets labels `ingest-alert`, `slack-failed`. `checkIngestAlerts` already goes YELLOW on an `ingest-alert` issue without `Delivered-by: n8n`, so no audit code changed. Success output goes nowhere (unchanged behaviour). Workflow stays `active: false`.
- Tests: `packages/ingest/ingest-alert-slack.test.ts` new case (wiring, edit target, labels, evaluated body equals the opened issue's lines with the new marker, no `Delivered-by: n8n`; fails without the workflow change). `packages/ingest/ingest-alert.test.ts` node-type list gains the new GitHub node.
- `harness/NIGHTLY_AUDIT.md` ingest-alerts section describes the failure path.

Left (George/ops): re-import the workflow on n8n.casepilot.io when activating it (same steps as #376). Both GitHub calls failing still leaves the alert in the n8n execution log only.
Decisions: none new.
