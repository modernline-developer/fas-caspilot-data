## 2026-10-20 03:09 (UTC) — Cursor Cloud Agent — #404 staleness schedule failures

Did: `scripts/audit-staleness.mjs` treats a successful `workflow_dispatch` on main as a fresh Nightly Audit, and the stale window is 30h instead of 24h. The query no longer locks `event=schedule`, so one list can include both schedule and dispatch successes. Tests cover the 27h20m delay, a dispatch recovery, and a hard fail at 30h.
Why: Scheduled `audit-staleness.yml` runs exited 1 with `Nightly Audit staleness: stale` (run 39264008365 and run 38274598973). The 24h window is shorter than GitHub's delay of the `23 9 * * *` cron: schedule successes on 2026-10-11 15:47Z and 2026-10-12 19:07Z were 27h20m apart, and the 16:02Z check failed before the later run started. Failed Nightly Audits (2026-10-18 privacy RED, 2026-10-15 buildHealth) are a separate signal and stay outside this change. #438 already stops the pull_request trigger; this does not redo that.
State: staleness unit tests green. Full smoke recorded in the PR.
Left: QA. George is not needed.
Decisions: none.
