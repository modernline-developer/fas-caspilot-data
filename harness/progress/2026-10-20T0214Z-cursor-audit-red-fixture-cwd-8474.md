## 2026-10-20 (UTC) — Cursor — RED audit fixture writes outside the repo (Fixes #52)
Did: the CLI test `CLI entry exits non-zero for RED fixture` spawns `nightly-audit.mjs` with `cwd` set to a temp directory. The dated report lands in that directory's `harness/audits/`. The test asserts the repo's `harness/audits/` is unchanged, stdout says `Overall: RED`, and the exit code is non-zero.
Checked: smoke green (1211).
Left: none.
