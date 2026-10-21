# claude/elegant-franklin-i8z6uw-alert-addr: ingest-failure-alert uses literal email addresses

- George, 2026-10-20: n8n.casepilot.io blocks `$env` in nodes, so importing `n8n/ingest-failure-alert.json` left the Send alert email From/To blank. He set them by hand (from george@casepilot.io to george@connectionscs.com) and asked for a PR that takes `$env` out of the repo file so the next import from main keeps them.
- `n8n/ingest-failure-alert.json`: `fromEmail`/`toEmail` are now those literal addresses, the same pattern as `n8n/grants-digest-weekly.json`.
- `packages/ingest/ingest-alert-email.test.ts`: the wiring test expects the literals; the guard that banned every literal address now allows exactly these two, so any other address still fails.
- `.env.example`: removed the unused `ALERT_EMAIL_TO`/`ALERT_EMAIL_FROM`. `harness/NIGHTLY_AUDIT.md`: email line updated.
- Live tests (George, 2026-10-20): failure → issue #471 + email; repeat → no new issue or email; recovery → #471 closed + "ingest recovered" email. Not yet live: the old workflow `HAlHEECkaQGTQ9sX` still holds `/webhook/ingest-failure-alert`.
