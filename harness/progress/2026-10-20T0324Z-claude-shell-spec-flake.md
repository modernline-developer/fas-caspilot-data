# shell.spec.ts:14 intermittent failure: test budget, not app behaviour

- Branch `claude/shell-spec-flake` from main 071fab7. Test-only change in `tests/e2e/shell.spec.ts`.
- Root cause: the test signs in four times and visits a dozen routes, each compiled on first hit by the dev server. On the default 30 s budget it ran out mid-test and failed at whichever step was running. Locally that was `toBeVisible(#nav-sheet)` once and `toHaveURL(/admin)` once; on main it failed at #361's merge.
- Measured locally with the fix: 34.1 s on a cold dev server (always over 30 s) and 26.7 s warm (within ~3 s of the limit, so slow runners tip it over).
- Fix: `test.setTimeout(120_000)` with the same reason note as `layout-parity.spec.ts` (ten other specs already raise it), plus a 15 s wait on the one post-click navigation, which can be /admin's first compile. No assertion removed or loosened.
