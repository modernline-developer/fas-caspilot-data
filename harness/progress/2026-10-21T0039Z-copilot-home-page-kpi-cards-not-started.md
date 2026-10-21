# copilot/home-page-kpi-cards-not-started: home page KPI cards

- Issue #480: when the selected period has no application or episode rows, show the same not-started wording in the summary and all three KPI cards.
- The cards show “—” with no delta, trend, or source footer. Existing non-empty states are unchanged.
- Added unit coverage and an e2e case for the synthetic second org, which has no rows in the selected reporting period.
- Focused unit tests, changed-file lint, and typecheck passed. Local app/Supabase is not running, so e2e remains unverified here.
- Left: run the repo smoke check and `pnpm gate`, secret scan, validation, then request QA.
