## 2026-10-20 (UTC) — Claude Code (cloud, Engineer) — merge gate blocks on any non-PASS QA verdict
Did: `scripts/merge-gate-hook.mjs` treats any word in `QA VERDICT <WORD> @ <sha>` (D-053) as a verdict, so a newer `QA VERDICT INCONCLUSIVE` (or HOLD etc.) after a PASS blocks the merge; only PASS at the head allows it. The legacy `## QA PASS|FAIL @ <sha>` form stays PASS/FAIL only, so request comments such as `## QA requested @ <sha>` are not verdicts. New test in `scripts/merge-gate-hook.test.mjs`; it fails on the old regex.
Why: QA's non-blocking follow-up on #417.
State: lint, typecheck and unit tests green.
Left: QA VERDICT and squash-merge by the Engineer Supervisor.
Decisions: D-013, D-053.
