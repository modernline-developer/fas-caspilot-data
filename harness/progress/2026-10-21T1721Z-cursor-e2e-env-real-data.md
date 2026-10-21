# 2026-10-21T1721Z — login/ahrf-county e2e env + real-data-safe assertions; methodology wording

- Branch cursor/e2e-env-real-data-cf30.
- tests/e2e/login.spec.ts and tests/e2e/ahrf-county.spec.ts: E2E_PASSWORD (falls back to the seed password) and E2E_SCREENSHOT_DIR (default test-results).
- ahrf-county: AHRF values are checked by shape (number, <11, Not published; HPSA None/Part/Whole) instead of exact seed counts.
- components/methodology/index.tsx: the "Placeholder weights" limit no longer says "Synthetic".
- QA FAIL @ 10227800: the redirect=/login tests wait for `load` and a visible h1 instead of `networkidle` (loginHits check kept). ahrf-county had no networkidle waits.
