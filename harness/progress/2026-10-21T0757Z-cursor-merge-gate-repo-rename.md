## 2026-10-21 07:57 (UTC) — Cursor (Engineer) — R6 merge-gate hook rename, PR #492
Did: scripts/merge-gate-hook.mjs gates aimogga/fas-evidence and the legacy name (REPO + LEGACY_REPO, regex for both); AGENTS.md no-merge rule.
State: PR #492 open; READY FOR QA posted at the head. Never merged by the engineer.
Evidence: scripts/merge-gate-hook.test.mjs: both names detected, other repos null. Local checks (Node 22, D-060): lint, typecheck, vitest and `nightly-audit --secrets-only` results are in the PR body.
Left: none.
Decisions: none new.
