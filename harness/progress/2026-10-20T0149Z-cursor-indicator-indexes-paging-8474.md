## 2026-10-20 01:49 (UTC) — Cursor Cloud Agent — #406 and #407 indicator index and paging

Did: fas-dev performance advisors on 2026-10-20 list 28 `unused_index` lints and no `unindexed_foreign_keys`. Those indexes are the foreign-key indexes from `20261017170000_f602b_db_performance.sql`. This migration does not drop them. It adds stored `vintage_year` and `public_indicator_source_vintage_year_idx`, and rewrites `public_indicator_latest_vintage` so the plan is an index scan (`security_invoker` stays on). `latestVintages` pages with `fetchAll`. A local read of 1001 synthetic rows returns 1001; the unpaged PostgREST read stops at 1000.
State: smoke green (lint, typecheck, 1211 unit tests). `pnpm test:db` 25 files, 1029 tests, green.
Evidence: EXPLAIN on 4000 synthetic rows uses `public_indicator_source_vintage_year_idx` (0.7 ms locally). fas-dev advisors were a read only; no db push.
Left: apply the migration to fas-dev after QA PASS (D-014). Re-check advisors there after it is applied.
Decisions: none. Unused FK indexes stay, because dropping them would bring the unindexed-foreign-key lint back.
