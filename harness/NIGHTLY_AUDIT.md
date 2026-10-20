# Nightly Audit

**Runs as:** a GitHub Actions cron (`on: schedule`) in `.github/workflows/nightly-audit.yml`; Cursor Automations are not used (implementation choice, see D-009 and `harness/PLUGIN_INVENTORY.md`). Cron `23 9 * * *` (UTC), about 2:23–3:23 a.m. Mountain depending on daylight time; `nightly-audit-backup.yml` (`7 14 * * *` UTC) dispatches it if no run succeeded in the last 26h. Scheduled runs may start late but never early.
**Permissions:** read-only on code and data; may open a PR that fixes documentation drift only.
**Cost:** stay under the per-run cap in DECISIONS.md D-009. Once F-601 ships, run `pnpm audit:nightly` and summarize its output instead of checking by hand.

## Checklist
| # | Area | Check | Severity if failed |
|---|---|---|---|
| 1 | Data freshness | Every active source succeeded within its expected cadence; list failures in the last 24h | High if 2 nights in a row |
| 2 | Data sanity | Row counts within ±20% of the previous vintage; no new null spikes; all 29 Utah counties present | Medium |
| 3 | Grants | Grants.gov key: YELLOW if last successful `grants_gov` ingest is older than 25 days ("at risk of 30-day lapse"), RED if older than 30 days; when `SIMPLER_GRANTS_API_KEY` is set, one authenticated search (`page_size` 1) keeps the key active (SKIPPED naming the env var when unset); list "pursuing" deadlines in the next 14 days | High (key), Low (deadlines: info) |
| 4 | Privacy | Suppression test suite passes against shared views; no cell < 11 in board/export views; RLS enabled on every table (Supabase advisors); secret scan of the last 24h of commits clean | **Critical** |
| 5 | Build health | Main branch CI green; preview and production deploys healthy; no new high/critical dependency vulnerabilities | High |
| 6 | Harness integrity | Every `passing` feature has an evidence link; `AGENTS.md` commands still run; docs don't reference missing files; `progress.md` updated for every merged PR | Medium |
| 7 | Cost | LLM dollar spend vs. cap (OpenRouter month-to-date vs $25, D-009). No LLM request count: the `llm_quota` store was dropped after D-003 went Gemini only. No Cursor plan since D-048 | High at 80% of a cap |

**Keys (F-601b, GitHub Actions repository secrets):** each reader runs only when its secret is set and prints SKIPPED naming it otherwise. `OPENROUTER_API_KEY`: OpenRouter `GET /api/v1/key` `usage_monthly` vs $25. There is no Cursor reader: George dropped the Cursor plan (D-048). `SUPABASE_ACCESS_TOKEN`: Management API security and performance advisors for fas-dev `zlizvzpatfyhdydfmxef` only (any other ref is refused), with intended WARNs in `harness/advisor-allowlist.json` (lint, name, reason, reviewer, expires; an expired entry is a finding). Supabase plan usage stays SKIPPED: the Management API has no usage or invoice endpoint. `SIMPLER_GRANTS_API_KEY` (F-501 AC3): one `POST` to `api.simpler.grants.gov/v1/opportunities/search` with `page_size` 1; the audit logs HTTP status only, never the key.

## Output
- `harness/audits/YYYY-MM-DD.md` using the template below, posted as a comment on the open `audit-report` issue and kept as the run's artifact and job summary (D-046; not committed, `harness/audits/*` is gitignored).
- One GitHub Issue per finding of Medium or higher, labeled `audit` + severity.
- Summary to the Chief of Staff; Critical findings escalate immediately.

```
# Nightly Audit — YYYY-MM-DD
Overall: GREEN | YELLOW | RED
Critical: <none | list>
High: <...>
Medium: <...>
Data freshness: <source: last success / vintage>
Spend: <LLM $ month-to-date vs cap; Supabase plan usage SKIPPED>
Doc-drift PR: <link | none>
```

## Ingest alerts (F-201)
`checkIngestAlerts` (needs `INGEST_ALERT_WEBHOOK_URL`; issue half needs `GITHUB_TOKEN`) goes YELLOW when:
- an unauthenticated synthetic POST to the n8n webhook returns anything but 401/403, or is a Cloudflare challenge (`cf-mitigated: challenge` header, or a 403 whose body is a CF challenge page). A plain n8n 403 ("Authorization data is wrong!") is healthy.
- an open or last-24h `ingest-alert` issue lacks the body line `Delivered-by: n8n`.

Discriminator: the n8n GitHub node and the app fallback (`IngestAlert.githubIssue`) both post as the same GitHub user with no app attribution and identical body lines, so author/app cannot tell them apart. Each path now writes an explicit last line: `Delivered-by: n8n` (workflow JSON) or `Delivered-by: app-fallback`. The live n8n workflow must be synced from `n8n/ingest-failure-alert.json`; until then n8n issues also count as unmatched.

Email (primary path, D-047; replaces the Slack post of #376/#379): after the GitHub issue node, the workflow emails source, error, run id, time and the issue link with n8n's Send Email node, the existing n8n SMTP credential `FAS digest mail` (the one the weekly grant digest uses), to george@connectionscs.com from george@casepilot.io (literal addresses in the node, like the grant digest; n8n.casepilot.io blocks `$env` in nodes, so an `$env` expression imported blank), without n8n's attribution footer (`appendAttribution: false`). A failed GitHub node still sends the email. An email that fails every retry takes the node's error output to `Mark email failure on issue`, which rewrites the issue's last line to `Delivered-by: email-failed` and adds the `email-failed` label, so `checkIngestAlerts` goes YELLOW on it (the webhook answers on receipt, so the app cannot see an email failure; only both GitHub calls failing leaves it in the n8n execution log alone). One email per failed run, same as the issue (no streak dedup on either path). The export stays `active: false`; ops activates it after QA PASS (D-014).

## Stale-source re-alert (F-201 hardening)
`checkStaleAlerts` catches failures older than the freshness check's 2-day run window: an active source with a cadence whose `last_success_at` is older than `CADENCE_DAYS[cadence]` and has no open `Ingest failed: <name>` issue gets one failure alert through `IngestAlert.notify` (n8n, then the GitHub fallback). The open issue is the failure streak, the same rule the n8n workflow uses, so a stale source alerts once, not nightly. When the source succeeds after its issue opened, the audit sends `kind: recovered`: n8n closes the issue and emails once (the fallback closes the issue). It goes YELLOW only when an alert is undelivered or the check cannot run. "On request" sources (`ojp_awards`) are skipped. Delivery needs `INGEST_REALERT=true`, set only for scheduled/dispatched runs on main; PR runs list what they would send. `INGEST_ALERT_SECRET`, `INGEST_ALERT_GITHUB_TOKEN` and `INGEST_REALERT` are in `SERVICE_CREDENTIALS`, so the audit's own `pnpm test` never sees them.
