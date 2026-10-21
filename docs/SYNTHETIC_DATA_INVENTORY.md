# Synthetic data inventory (issue 481)

Status is **keep**, **remove**, or **test-only**. Test-only artifacts stay in the repo for unit tests and local/CI `supabase db reset`. They are not migrations and must not be loaded into a hosted database. The hosted delete is `scripts/cleanup-synthetic.mjs`. That script was not run. It waits on George.

QA logins that stay, in `supabase/seed.sql` and in the cleanup script's keep list: `admin@example.test`, `staff@example.test`, `board@example.test`, `other@example.test`, `other-admin@example.test`, `norole@example.test`, `org-norole@example.test`.

## Runtime

| Artifact | Status | Notes |
|---|---|---|
| `MethodologyQuery.build` synthetic flag | remove (this change) | The label is true only when the stored `need_score_config.version` contains `synthetic`. Preview no longer adds "Synthetic data" to a real version. A `v2-synthetic` row still shows the label. No approved config still returns null (existing empty state). Scores come only from stored rows. |
| `lib/packets/model.ts` sentence "Synthetic placeholder weights are in use." | keep | It follows the methodology flag above. It does not invent a score. |
| Shell and login "Synthetic data" badge (`syntheticBadgeVisible`, `PREVIEW_FOOTER`) | keep | Environment chrome when `NEXT_PUBLIC_ENV` is not `production`. It is not a metric. Removing it is left: login and shell e2e lock the badge. |
| Login example "23 days" (`app/login/page.tsx`) | keep | A labeled example on the sign-in page (DS-14), not a stored figure. Removing it is left. |
| `COUNTIES`, `MEASURES`, `REASONS` in `lib/synthetic/generate.ts` | keep | The 29 Utah counties and the intake enums. App and ingest import these. They are not generated case rows. Moving them out of `lib/synthetic` is left (line cap). |
| `generate()`, `toSql()`, `lib/synthetic/knowledge.ts` | test-only | Called from `pnpm seed:synthetic` and tests. `lib/synthetic/cli.ts` calls `assertLocalSupabase` before `psql`, so the command refuses a non-local host. No `app/` or `components/` file imports the CLI. |
| `FAS_PROFILE_SYNTHETIC` in `lib/grants/profile.ts` | test-only | Imported by tests. The profile page uses `loadOrgProfile` and the existing error state when the org row is missing. It does not fill the synthetic profile. |
| Staff home, need map, board empty states | keep | Already render not-started / not available / not approved when the stored rows are absent. They do not assume the synthetic org id. |

## Seeds and hosted rows

| Artifact | Status | Notes |
|---|---|---|
| `supabase/seed.sql` QA users and identities | keep | Local/CI sign-in. Header says the file is local and CI only. |
| `supabase/seed.sql` org shells `FAS Synthetic` and `Other Synthetic` | keep | The QA users' `org_id`. The cleanup script does not delete `org`. |
| `supabase/seed.sql` fact rows (cases, episodes, outcomes, synthetic opportunities `syn-%`, `v2-synthetic` / seed `v1` / `v3-draft`, `v0-synthetic-test`, example sources, `/synthetic/` files, fictional `org_knowledge`) | test-only | Still loaded by local `supabase db reset` so e2e can run. Not a migration. |
| `scripts/cleanup-synthetic.mjs` | keep (unrun) | Outside `supabase/migrations`. Dry-run prints counts. Apply deletes the fact rows above and leaves auth users, the two org shells, `geo_county`, `fas_service_county`, and real source/config versions (`v1-poverty-uninsured`, `v3-mental-health-draft`, `v0-draft`, and any version whose name does not match the synthetic predicates). Refuses fas-prod and the non-FAS project. A hosted host needs `--allow-hosted` plus confirm token `issue-481-george`. Not executed. |
| `pnpm seed:synthetic` | test-only | Local Supabase only (`assertLocalSupabase`). |

## Fixtures (test-only)

These stay. Nothing in app boot loads them into a hosted database.

- `tests/golden/synthetic-20.json` and the other `tests/golden/*.json` expected outputs
- `tests/fixtures/**` including `tests/fixtures/hrsa_ahrf/utah-synthetic.csv` (small stand-in, not a raw HRSA file)
- `tests/db/*.test.ts` and unit tests that call `generate()`

Deleting these fixtures is left. The issue says fixtures stay for tests, and removing them does not fit the line cap without breaking the gate.
