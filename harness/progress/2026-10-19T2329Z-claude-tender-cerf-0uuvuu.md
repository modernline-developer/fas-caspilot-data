## 2026-10-19 23:29 (UTC) — Claude Code (cloud, Engineer) — merge gate accepts the D-053 QA verdict format
Did: `scripts/merge-gate-hook.mjs` now accepts `QA VERDICT PASS|FAIL @ <sha>` (D-053) as well as the older `## QA PASS|FAIL @ <sha>`. The verdict must still start a line, so a mention inside a sentence or code span does not count. The "no verdict" message names both forms. New test in `scripts/merge-gate-hook.test.mjs`; it fails on the old regex.
Why: during the Gemini-only train (#361–#363), QA posted D-053 verdicts the gate could not read, so a gated merge would have been refused with "no QA PASS comment".
State: lint, typecheck and unit tests green.
Left: QA VERDICT and squash-merge by the Engineer Supervisor.
Decisions: D-013, D-053.
