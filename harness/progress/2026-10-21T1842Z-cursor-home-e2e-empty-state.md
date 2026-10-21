# 2026-10-21T1842Z — home e2e summary accepts the not-started empty state

- Branch cursor/home-e2e-empty-state-cf30.
- tests/e2e/home.spec.ts: the DS-10a /staff and /admin summary assertion also accepts "No applications yet. FAS applications haven't started." (lib/staff/home.ts NOT_STARTED), so it passes on fas-dev without synthetic rows and on the local seed.
- QA fixes: home.spec reads E2E_PASSWORD (seed fallback, ported by hand from #507); tile data-state also accepts not-started only when the summary is the not-started sentence; the other@example.test not-started test is skipped unless PLAYWRIGHT_BASE_URL is unset (local seed) or E2E_SEED_USERS=1.
