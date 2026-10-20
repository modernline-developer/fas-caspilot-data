## 2026-10-20 01:44 (UTC) — Cursor Cloud Agent — #404 nightly audit trigger

Did: Removed the `pull_request` trigger from `.github/workflows/nightly-audit.yml`. The `23 9 * * *` schedule and `workflow_dispatch` stay, and a newer run on the same ref cancels the older one. The audit script is unchanged. Staleness still requires a successful schedule run on main within 24h; the failure line now includes how many hours ago that run was.
State: smoke green (lint, typecheck, 1212 unit tests).
Evidence: Scheduled `audit-staleness.yml` failures (for example run 39264008365) printed `Nightly Audit staleness: stale`. The last successful schedule run was older than 24h because that day's Nightly Audit exited 1 (2026-10-18 run 39131217364, privacy RED on exact dates in packets; 2026-10-15 run 38749463390, buildHealth test failed). The check did not mis-parse the API. The latest pair is green: Nightly Audit schedule 2026-10-19T16:31Z (run 39286128024) and staleness 2026-10-19T22:36Z (run 39336163053). Counting a failed audit as fresh, or widening 24h, would weaken the check (D-016 and the existing tests). Packet privacy fixes are outside this lane.
Left: QA. George is not needed.
Decisions: none.
