## 2026-10-20 03:20 (UTC) — Cursor Cloud Agent — #26 CI structure guard

Did: `scripts/ci-structure.mjs` parses `.github/workflows/ci.yml` (quoted keys included) and requires the `ci` and `secret-scan` jobs, their check steps, and the exact `run` commands. It rejects `if`, `continue-on-error`, `shell`, `working-directory`, `defaults`, `strategy`, a skipped `needs`, duplicate job names, an unpinned `@v4` action, and a dropped `push` trigger. The docs-only `if` from #72 stays, only as that exact expression. `package.json` lint, typecheck, test, test:db and test:e2e are pinned. `actions/upload-artifact` is pinned to the current v4 commit.
State: lint, typecheck, 1239 unit tests green after merging main (including #441's Markdown-only docs path).
Left: QA. Did not add actionlint or edit the ruleset.
Decisions: none.
