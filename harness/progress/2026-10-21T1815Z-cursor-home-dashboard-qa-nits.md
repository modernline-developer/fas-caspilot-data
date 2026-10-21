# Home dashboard follow-up: #504 QA non-blocking items (issue #503)

- Provider stub copy: "Provider onboarding is not available".
- lib/home/highlights.ts no longer imports lib/synthetic/generate; county names come from the stored geo_county table (Utah rows), with the FIPS code as fallback.
- tests/e2e/home.spec.ts reads E2E_PASSWORD, falling back to the local seed password. Evidence: lib/home/highlights.test.ts.
