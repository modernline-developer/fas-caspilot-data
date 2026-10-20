## 2026-10-20 (UTC) — Claude Code (cloud, Engineer) — shell e2e gets a 120 s test budget
Did: `tests/e2e/shell.spec.ts` sets `test.setTimeout(120_000)`, the same budget as visual/home/layout-parity. The single test signs in four times, runs six axe scans and takes nine full-page screenshots against `pnpm dev` with two workers, so the default 30 s ran out on main CI at 5abb95b (all three attempts; the first while waiting on `expect(menu).toBeFocused()` at line 86). Focus return itself is deterministic (Radix `onCloseAutoFocus` focuses the menu button), so no product change.
State: lint and typecheck green; e2e not run locally (no Docker for local Supabase in this container), CI runs it.
Left: QA VERDICT and squash-merge by the Engineer Supervisor. If it times out even at 120 s, split the test per role.
Decisions: D-013.
