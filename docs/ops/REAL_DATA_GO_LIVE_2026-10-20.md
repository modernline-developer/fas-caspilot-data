# Real data go-live: where things stand and who does what (2026-10-20)

Prepared by the Engineer session for George. This is a working checklist that follows `docs/RUNBOOK_REAL_DATA.md` and D-045. It holds no data values and no secrets.

## What "real data in, synthetic out" means here

- **Production app** (`fas-caspilot-data.vercel.app`) today reads the synthetic `fas-dev` project. It shows real data the moment its production Vercel variables point at `fas-prod` (runbook 3.5). Nothing has to be deleted: `fas-prod` was built from migrations only and has never held a synthetic row.
- **`fas-dev` keeps the synthetic data on purpose.** Previews, CI, e2e and the nightly audit depend on it (runbook section 7). Removing synthetic rows from `fas-dev` would break every PR check, so that is not part of this change.
- **First real data is aggregate totals only** (D-045, runbook 5a). Client-level uploads (runbook section 5) wait for F-603: the written legal opinion and signed BAAs.

## Status of the gates (checked 2026-10-20 by read-only calls)

| Gate | Status | Evidence |
|---|---|---|
| Supabase org on a paid plan | DONE | The Supabase org reads `plan: pro` |
| `fas-prod` exists, separate from `fas-dev` | DONE | ref `jhgkqedyflfranngnodr`, ACTIVE_HEALTHY, us-west-1 |
| Schema applied to `fas-prod` | PARTIAL | 46 migrations per D-045; main now has 48 plus PR #409's. Catch-up SQL: `docs/ops/fas-prod/` |
| F-602 security review clean | IN PROGRESS | #429 and #432 merged today; #409's migration (20261019221000) is now applied on fas-dev and the PR is in QA; #420 stacked on #409 |
| fas-dev leaked-password protection | DONE today | turned on via the management API (org is Pro now) |
| Dry run on synthetic data | DONE | `tests/db/real-load-dry-run.test.ts` 6/6 on main, runs in every CI |
| Legal opinion and BAAs (F-603) | OPEN, George | needed only before client-level rows; recommended as a short check for totals too |
| Retention period decided | OPEN, George | runbook section 1, last bullet |

## George's steps, in order (nobody else can do these)

1. **Run the catch-up SQL** in the fas-prod SQL editor, in order: `docs/ops/fas-prod/2026-10-20-catchup.sql`, then `docs/ops/fas-prod/2026-10-21-since-catchup.sql`. Check the `select` lines at the bottom of each file. Keep the output as evidence for issue #442.
2. **Create the FAS org row and real accounts** (runbook 3.4): org `Family Advocacy Services`, state `UT`, UEI `CZ9FYJUKH2S9`; users through Supabase Auth with `app_metadata.role` and `app_metadata.org_id`. No `example.test` accounts.
3. **Production Vercel variables** (runbook 3.5): set the `production` target of `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and a fresh `INGEST_TOKEN` to fas-prod values. Leave `preview` and `development` on fas-dev. Today all three targets share the fas-dev values, so edit the production target only. Then check Settings → Git for the Ignored Build Step noted in D-014 and remove it so `main` deploys.
4. **fas-prod Auth settings** (runbook 3.6): leaked-password protection on, minimum length 12, sign-ups off.
5. **n8n production copies** (runbook 3.7) pointed at the production ingest URLs with the fresh token, then **run the public-data ingests once** (3.8): ACS, SAHIE, SAIPE, then the need-score recompute. `/data-freshness` should read Current for every source.
6. **Smoke the empty app** (3.9) as admin, staff and board: `/api/health` both checks ok, `/staff` "not available yet", `/board` public cards only, `/need-map` ranks 29 counties.
7. **Enter the aggregate totals** (5a) on `/staff/entry`: one row per quarter and metric, county optional. Record who, which quarters and the date on issue #442. Never values.
8. **Afterwards**: remove or set read-only the Supabase connector's access to fas-prod (runbook section 7, D-045). Record the go-live date in `harness/DECISIONS.md` as a new decision superseding D-023.

## What the team finishes without you

- Drive #409, #420 and #432 to QA PASS and merge (F-602 gate). #409 and #420 each carry a migration that must reach fas-dev together with the merge.
- Second catch-up bundle is `docs/ops/fas-prod/2026-10-21-since-catchup.sql` (`intake_rollback` service-only, the M4 anchor-date index, AHRF columns, and `public_indicator_current`).
- Tooling note for future function migrations: the Supabase connector hangs on PL/pgSQL function bodies, so a migration that defines a function is applied to fas-dev from the SQL editor (as 20261019221000 was on 2026-10-20) or with the CLI from a machine that can reach the database port.

## Evidence trail

Every step above has a line on issue #442 to fill. Keep screenshots of the RLS column, the health JSON and the freshness page, as the runbook asks.
