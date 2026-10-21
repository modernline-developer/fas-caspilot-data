# Synthetic data inventory (issue 481)

Status is **keep**, **remove**, or **test-only**. Test-only artifacts stay in the repo for unit tests and local/CI `supabase db reset`. They are not migrations and must not be loaded into a hosted database. The hosted delete is `scripts/cleanup-synthetic.mjs`. That script was not run. It waits on George.

QA logins that stay, in `supabase/seed.sql` and in the cleanup script's keep list: `admin@example.test`, `staff@example.test`, `board@example.test`, `other@example.test`, `other-admin@example.test`, `norole@example.test`, `norole2@example.test`, `org-norole@example.test`.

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
| `scripts/cleanup-synthetic.mjs` | keep (unrun) | See "Cleanup script" below. Not executed. |
| `pnpm seed:synthetic` | test-only | Local Supabase only (`assertLocalSupabase`). |

## Fixtures (test-only)

These stay. Nothing in app boot loads them into a hosted database.

- `tests/golden/synthetic-20.json` and the other `tests/golden/*.json` expected outputs
- `tests/fixtures/**` including `tests/fixtures/hrsa_ahrf/utah-synthetic.csv` (small stand-in, not a raw HRSA file)
- `tests/db/*.test.ts` and unit tests that call `generate()`

Deleting these fixtures is left. The issue says fixtures stay for tests, and removing them does not fit the line cap without breaking the gate.

## Cleanup script (`scripts/cleanup-synthetic.mjs`, not run)

- **Target allowlist.** Runs only when `SUPABASE_DB_URL` is `db.zlizvzpatfyhdydfmxef.supabase.co` and `SUPABASE_URL` is `zlizvzpatfyhdydfmxef.supabase.co` (fas-dev), or both are localhost. Pooler hosts, prod and every other ref are refused. fas-dev also needs `--allow-hosted`, and every mode needs `CLEANUP_SYNTHETIC_CONFIRM=issue-481-george`.
- **Markers only.** Rows go only by a known seed id (F-103 `uid(n)` ids built from exact ranges, fixed run/award ids) or an explicit marker (`syn-%` opportunities, `%synthetic%` version/config names, `/synthetic/` files, `example-*` sources, `Synth Recip`, `action = 'seed'`). No step deletes by org id alone. `aggregate_submission`, `org_knowledge`, `org_knowledge_version`, `org` and `auth.*` are never touched (unit test enforces this).
- **Count check.** `--apply` first counts every step and aborts (exit 3) unless each count equals the expected value. fas-dev defaults come from QA's read-only counts below; `--expect=table:n,...` overrides them (required for localhost).
- **Backup.** Next it writes `backups/cleanup-synthetic-<UTC time>.json` (gitignored) holding every targeted row. If any read fails or a row count differs, it aborts (exit 4) before any DELETE. The deletes run in one transaction.
- **Restore.** `CLEANUP_SYNTHETIC_CONFIRM=issue-481-george node scripts/cleanup-synthetic.mjs --restore=backups/<file>.json --allow-hosted` re-inserts the rows, parents first, in one transaction (`json_populate_recordset`, `ON CONFLICT DO NOTHING`). The target allowlist applies here too.

**Counts.** QA's read-only fas-dev counts with these predicates (2026-10-21), which are the `--apply` defaults (`EXPECTED_FAS_DEV`): case 200, application 200, authorization 171, delivery_episode 171, outcome_measure 171, provider 12, upload_batch 1, need_score 29, need_score_config 1 (v2-synthetic); every other step 0, including match_result (its 138 v1-draft/v1.1-draft rows stay) and application_draft/strategy_draft. Never deleted: org_knowledge 43, org_knowledge_version 48, aggregate_submission 0.
