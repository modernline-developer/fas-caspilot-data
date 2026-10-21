# After fas-dev loses its synthetic rows (issue 481)

What each consumer relies on once `scripts/cleanup-synthetic.mjs` has run on fas-dev. Nothing here changes until George runs it.

- **e2e (Playwright).** Runs against `pnpm dev` on 127.0.0.1 with local Supabase from `supabase start`, which loads `supabase/seed.sql`. It never reads fas-dev, so synthetic cases, opportunities and QA logins stay available locally. The `*@example.test` logins (including `norole2@example.test`) also stay on fas-dev.
- **CI (`.github/workflows/ci.yml`, run locally under D-060).** Lint, typecheck and vitest use fixtures and `generate()`. `pnpm test:db` uses local Docker Supabase plus the seed; `assertLocalSupabase` refuses hosted hosts. No CI step depends on fas-dev rows.
- **Preview deployments.** Previews and prod read fas-dev. After cleanup the staff, need-map, board and methodology views show their existing empty states (not started / not approved) until staff enter real quarterly totals into `aggregate_submission`. `/api/health` does not depend on data. Reviewers who need populated screens use local `supabase db reset` or `pnpm seed:synthetic` (local only), never fas-dev.
- **Org knowledge and totals.** The FAS org's `org_knowledge` and `aggregate_submission` rows are never deleted, so real entries made before or after cleanup survive.
- **Rollback.** Restore from the JSON backup the script writes (see `docs/SYNTHETIC_DATA_INVENTORY.md`).
