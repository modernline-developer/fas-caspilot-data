# n8n workflows

Exported from n8n.casepilot.io (n8n Cloud). Every workflow is imported **inactive**; George activates it (D-014, D-039). Workflows reference n8n credentials by name and id, never secret values and never `$env` (n8n Cloud has none).

## ingest-failure-alert

Webhook `POST /webhook/ingest-failure-alert` (Header Auth credential "FAS ingest alert secret", header `X-FAS-Alert-Secret`). Callers: every ingest route on failure (`IngestAlert.notify`) and the nightly audit's stale-source re-alert (`checkStaleAlerts`).

Payload (public-source ingest metadata only; no FAS client data, no secrets):
`{ source, status, kind: "failure" | "recovered", error, ingestRunId, at, issueNumber? }` (no `kind` means failure).

Flow and dedup — the open GitHub issue titled `Ingest failed: <source>` (label `ingest-alert`) is the failure streak:
1. **Failure, no open issue for the source** → open the issue (`Delivered-by: n8n`) → send one email.
2. **Failure, issue already open** → nothing (no repeat email).
3. **Recovered, issue open** → close the issue → send one "recovered" email.
4. **Recovered, no open issue** → nothing.

The issue is created before the email, and the email node continues on error, so a mail failure never loses the alert. If n8n itself is unreachable the app opens (or, on recovery, closes) the same issue directly (`INGEST_ALERT_GITHUB_TOKEN`).

Email: subject `[FAS] Ingest failed: <source>` / `[FAS] Ingest recovered: <source>`; body has source, time (UTC), ingest run id, error summary (redacted, ≤ 300 chars) and the issue link.

| Name | Where | What |
|---|---|---|
| `ALERT_EMAIL_TO` | n8n → Variables | Recipient address for alert emails |
| "FAS digest mail" | n8n credential (SMTP) | Sending mailbox (reused from the grants digest) |
| "GitHub account" | n8n credential | Lists, opens and closes `ingest-alert` issues |
| `INGEST_ALERT_SECRET` | Vercel env + GitHub Actions secret | Webhook header secret (app and nightly audit) |

If the n8n plan has no Variables, type the recipient into the "Send alert email" node's To field after import.
