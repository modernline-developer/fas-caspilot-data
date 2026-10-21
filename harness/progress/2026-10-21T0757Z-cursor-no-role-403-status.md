## 2026-10-21 07:57 (UTC) — Cursor (Engineer) — R1 / #73 item 2, PR #491
Did: middleware rewrites a no-role user's direct /403 visit with status 403 (deny() already did for blocked pages).
State: PR #491 open; READY FOR QA posted at the head. Never merged by the engineer.
Evidence: lib/auth/norole-403-status.test.ts (vitest); new e2e case in tests/e2e/status-pages.spec.ts. Local checks (Node 22, D-060): lint, typecheck, vitest and `nightly-audit --secrets-only` results are in the PR body.
Left: QA to run the e2e and the 375px axe check (needs local Supabase).
Decisions: none new.
