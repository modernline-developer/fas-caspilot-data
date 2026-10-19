## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — F-201: the email alert reuses George's existing n8n SMTP credential (Refs F-201)
George, 2026-10-19: "i already have SMTP creditionals for inside of n9n". The only SMTP credential in the repo's n8n exports is `FAS digest mail` (id `Cm0vSkudxS23Diz1`, used by `n8n/grants-digest-weekly.json`).

Did: `n8n/ingest-failure-alert.json` `Send alert email` now references that credential instead of the placeholder `FAS alert SMTP` / `fasAlertSmtp` from #384, so the import links it and the node is not left failing until a credential is picked. Test in `packages/ingest/ingest-alert-email.test.ts` asserts the alert's SMTP credential equals the digest's. `.env.example`, `harness/NIGHTLY_AUDIT.md` and a D-047 amendment updated.
Left (George): on n8n.casepilot.io set `ALERT_EMAIL_TO` and `ALERT_EMAIL_FROM` (the sender should be an address that SMTP login may send as), import and activate the workflow, send one synthetic failure. If the credential has a different name on the server, pick it on the node after import.
Decisions: D-047 amendment.
