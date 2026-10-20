## 2026-10-20 01:37 (UTC) — Cursor Cloud Agent — F-604 synthetic onboarding dry run

Did: `docs/RUNBOOK_REAL_DATA.md` now stops a real load until F-603 (legal opinion and BAAs) and George's approval, and names the real rollback path (`POST /api/intake/rollback` → `intake_rollback(batch_id)` via `RollbackHttp`). Added `pnpm onboarding:dry-run` (`scripts/onboarding-dry-run.mjs`, loader `scripts/onboarding-ts-hook.mjs`). It refuses any non-local host, runs `pnpm seed:synthetic`, and prints PASS/FAIL for prerequisites, local_only, synthetic_seed, counties, validation (`CommitHttp`), upload (`intake_commit`), suppression (M1/M4/M6 shared views), rollback, and signoff. Unit tests cover those steps. No GitHub issue for F-604.
State: smoke green (lint, typecheck, 1214 unit tests). Local dry run all nine steps PASS on synthetic data.
Evidence: `/opt/cursor/artifacts/f604-onboarding-dry-run.log`.
Left: George still closes section 1 and performs or approves the real load. `tests/db/real-load-dry-run.test.ts` is unchanged.
Decisions: none.
