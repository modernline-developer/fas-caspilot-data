## 2026-10-18 00:18 (UTC) — Claude Code (cloud, Engineer) — F-306 fix: complementary suppression in the SQL shared views (QA audit 2026-10-18)
Did:
- **Leak confirmed.** Before this change, `m4_completion_by_income_band_shared` applied only per-cell suppression. On the local seed, synthetic org `aaaa…` showed band a (12 of 15) and hid only band c, while the dashboard publishes the M4 total, so band c could be worked out. `m6_dollars_by_provider_group_shared` had the same problem: one group hidden, the other shown, and the M6 card footer shows n = total episodes. `m1_summary_shared` is one row per org with no table or total, so it is not affected.
- **New forward-only migration** `20261018010000_f306_complementary_shared_views.sql`. It recreates the M4 and M6 shared views (`CREATE OR REPLACE`, still `security_invoker`, same columns, types and grants) using the same rule as `suppressTable`:
  - for each org and count column, when the column total is shown and exactly one row is hidden, the next-smallest shown row is hidden too;
  - ties go to the band or group name in code-point order;
  - rates, and M6 dollars, are hidden along with their count.
  - It adds two trailing columns, `suppressed` and `complementary`.
- **`tests/db/metrics-views.test.ts`**:
  - Fixture org F306 (bands 30/25/5; 8 affiliated and 52 other episodes) pins exact rows: c hidden, b complementary, a shown, both M6 groups hidden.
  - For every org in the DB, both views equal `compute.m4` / `suppressTable` on the same base-view rows, and no count column has exactly one hidden cell under a shown total.
  - Both new tests fail against the old view definitions and pass with the migration.

State: lint, typecheck, unit tests (1114) green. With Docker and Supabase CLI 2.120.0 started locally: `supabase db reset` is clean and `pnpm test:db` passes (21 files, 992 tests).
Left:
- TS M6 (`lib/dashboard/metrics-query.ts` `compute.m6`) still hides only per cell. The dashboard can show one group next to n = total episodes, so it doesn't match the SQL view yet.
- M6's group set differs: TS always lists both groups (a 0-episode group counts as hidden), but SQL has a row only for groups with episodes.
- These two points are a design question for the Engineer Supervisor (it touches PRIVACY rule 7, "M6 always appears"), so they are not changed here.

Decisions: none new.
