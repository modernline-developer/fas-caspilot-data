## 2026-10-19 04:30 (UTC) — Claude Code (cloud, Engineer) — D-045: real data starts as aggregate totals in fas-prod (Refs F-604)
George, 2026-10-19: "lets start getting the real data and remove the syntetic data". He chose "Totals only (Recommended)" and "Yes, totals-level setup (Recommended)".

Did:
- Applied the four merged, QA-passed migrations fas-dev was missing (f211 service area, f210 v3 need-score draft, org profile settings, org settings value checks); checked 29 service counties, v3 row present and unapproved, `org_settings_save` grants (anon no, authenticated yes), helper not callable by authenticated, `rls_guard_violations()` empty.
- Created the Supabase project `fas-prod` (ref `jhgkqedyflfranngnodr`, Casepilot org, us-west-1) on the Free plan; no cost charged. Empty schema only: no seed, no users, no data.
- fas-prod schema: migrations 1–14 applied through the Supabase connector; 15–46 timed out from the session (the connector never reached the database, nothing half-applied), so George ran them in the fas-prod SQL editor from one generated file (all 32 files in order inside BEGIN/COMMIT, with a guard that stops on a database that already has them; tested on a local database at migration 14). Fingerprint of 11 schema areas plus reference rows matched a migrations-only local build exactly. Data tables, auth users: 0. Advisors: security 2 WARN, both intended (`intake_rollback`, `org_settings_save` are SECURITY DEFINER with their own role and org checks); performance 42 INFO unused indexes (empty database).
- D-045 in `harness/DECISIONS.md`; runbook: status line, section 1 note for the aggregate-only start, section 3 step 1 marked done, new section 5a (aggregate-only load).

Left (George):
- Upgrade the Casepilot org to Pro before any real data (Free projects pause after a week idle; no daily backups).
- Approve `v3-mental-health-draft` again on the fas-dev app (the row did not exist there before today), then recompute.
- Runbook section 3 steps 4–9, then section 5a.
QA FAIL at d5d6aa0 (runbook 5a said the database hides aggregate totals under 11; the app does, in `aggregateTotals`): fixed, and runbook section 0 now records the D-045 exception.
Decisions: D-045.
