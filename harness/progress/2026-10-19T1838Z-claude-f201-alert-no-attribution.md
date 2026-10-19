## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — F-201: alert email without n8n's attribution footer (Refs F-201)
George, 2026-10-19: "remove the n8n attribution footer from the email".
Did: `n8n/ingest-failure-alert.json` › `Send alert email` sets `options.appendAttribution: false`. n8n's Send Email node (v2.1+, this one) otherwise appends "This email was sent automatically with n8n"; checked in n8n's `EmailSend/v2/send.operation.ts` (`appendAttribution` defaults to true for nodeVersion ≥ 2.1). Test in `packages/ingest/ingest-alert-email.test.ts`; `harness/NIGHTLY_AUDIT.md` ingest-alerts line.
Not changed: `n8n/grants-digest-weekly.json` (F-505) still uses the default; its digest email would show the footer too.
Decisions: none new.
