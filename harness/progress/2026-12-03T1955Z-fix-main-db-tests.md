# main CI: two Database tests failing (funder_updates FK index, cleanup-synthetic QA count)

- Found when CI first ran on modernline-developer/fas-caspilot-data (#2, a branch with no DB changes). Both failures come from main.
- `tests/db/perf-guard.test.ts` (F-602b, lint 0001): `funder_updates.funder_updates_funder_org_fkey` (composite `(funder_id, org_id)`, added by 20261021192500 for #503) had no index starting with its columns. New forward-only migration `20261203200000_funder_updates_funder_org_idx.sql` adds `funder_updates (funder_id, org_id)`.
- `tests/db/cleanup-synthetic.test.ts` (#481): it expected `admin_after = QA_EMAILS.length` (8). The keep list includes `norole2@example.test`, which exists on fas-dev but is not in `supabase/seed.sql`, so local and CI have 7. The test now counts the QA logins present before the apply and requires the same count after. The keep list and seed are unchanged.
- Evidence: CI Database tests job on this PR. test:db was not run locally; the CI Database tests job is the check.
- CI budget: after the two DB fixes, the first full run was cancelled at the 25-minute job limit mid-e2e. The repo is now private, so ubuntu-latest has 2 vCPUs and Playwright defaulted to 1 worker for 191 tests against `pnpm dev`. `ci.yml` `timeout-minutes` 25 → 45; `playwright.config.ts` `workers: 2` on CI; the #26 guard `scripts/ci-structure.mjs` pins the new 45.
