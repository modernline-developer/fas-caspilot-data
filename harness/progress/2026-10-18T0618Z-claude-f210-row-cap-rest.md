## 2026-10-18 06:18 (UTC) — Claude Code (cloud, Engineer) — F-210 follow-up: the reads #349 left still cut at 1000 rows
Did:
- Every read below now pages with `fetchAll` (`lib/db/fetch-all.ts`) after a total order on a unique column; columns and filters unchanged.
  - `lib/need-score/recompute.ts`: `public_indicator` by `indicator_code` (F-210 recompute), `.order('id')`.
  - `lib/strategy/snapshot.ts` `loadServiceIndicators`: `public_indicator` by `geo_fips` (strategy snapshot), `.order('id')`.
  - `lib/packets/cross-scope.ts` `CrossScope.load`: confirmed it reads `m4_m5_m6_episodes` (not `public_indicator`) unpaged; now `.order('episode_id')`. Read errors still give null (fail closed).
  - `lib/dashboard/metrics-query.ts` `MetricsQuery.load`: the five metric views (M1–M6, O1; dashboard, board and packets) each order by their unique column (`case_id`, `application_id`, `episode_id`, `id`). Without this the statewide M4 the cross-scope guard compares against was itself cut.
  - `case` reads: `lib/dashboard/query.ts` (referral filter), `lib/packets/query.ts` (service counties), `lib/packets/audit.ts` (audit county list), `.order('id')`.
  - `lib/grants/match-query.ts`: open `opportunity` rows in `recompute` and `match_result` rows in `list`, `.order('id')`.
- Tests: `lib/db/row-cap-more.test.ts` (6 cases, 2,001 rows against the 1000-row capped fake; each fails without its fix), plus a capped-fake case in `lib/need-score/recompute.test.ts` (3 pages). `tests/fixtures/postgrest-fake.ts` gains `in`, `gte`, `lte` and a no-op `or`. Existing fakes in 5 test files learn `range`.

State: lint, typecheck, unit tests (1145) green.
Left:
- Not changed, small by design (one row per county / source / config, or capped by `.limit`): `geo_county`, `source_registry`, `need_score*`, `match_config`, `fas_service_county`, `aggregate_submission` per period, `pipeline_status`, `upload_batch` (`.limit(50)`), `ingest_run` (`.limit(500)`).
- `lib/grants/match-query.ts` `awardLines` asks `.limit(2000)` from `award_history`, but the server cap returns at most 1000. Whether to page it or lower the limit is a follow-up (it is a size guard, not a full read).
- Not changed: `lib/staff/todo.ts` `m3_never_started` (not-started applications only), `lib/grants/digest-http.ts` `match_result` (same shape as `list`), `lib/grants/award-abstract.ts`, `lib/strategy/winners.ts` (reads by a short id list). Candidates for the next row-cap pass if those tables grow.
Decisions: none.
