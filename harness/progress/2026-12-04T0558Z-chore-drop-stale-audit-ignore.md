# Nightly audit: drop the stale braces ignore (buildHealth YELLOW)

- A local `pnpm audit:nightly` run (no secrets, 2026-12-04) was YELLOW on one finding: `harness/audit-ignores.json` still ignored GHSA-vfj7-8cjw-p6xm (`braces`, dev-only), which expired 2026-11-08 and no longer matches any advisory. `pnpm audit` reports none, and `braces` is 3.0.3.
- Ignore list is now `[]`. A re-run of the audit reports buildHealth GREEN (Overall stays YELLOW/SKIPPED only for checks that need secrets, #5).
