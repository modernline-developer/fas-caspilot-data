## 2026-10-21 07:57 (UTC) — Cursor (Engineer) — R3 / #457 F-505, PR #494
Did: lib/grants/digest-workflow.test.ts asserts n8n/grants-digest-weekly.json is inactive, schedule-only, with no webhook URL and no inline secret.
State: PR #494 open; READY FOR QA posted at the head. Never merged by the engineer.
Evidence: New test plus digest.test.ts and digest-http.test.ts pass. Local checks (Node 22, D-060): lint, typecheck, vitest and `nightly-audit --secrets-only` results are in the PR body.
Left: QA verdict; feature_list flip is QA's.
Decisions: none new.
