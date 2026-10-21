## 2026-10-20 (UTC) — Cursor Cloud Agent — #465 Grants.gov key lapse check (F-501 AC3)
Did: refined `evalGrants` to YELLOW after 25 days ("Grants.gov key at risk of 30-day lapse") and RED after 30; added `pingGrantsGovKey` (one authenticated search, HTTP status only; SKIPPED when `GRANTS_GOV_API_KEY` unset); wired into `checkGrantsAndRls`; documented in `harness/NIGHTLY_AUDIT.md` and the nightly-audit workflow env.
State: smoke green; unit tests cover GREEN / YELLOW / RED / SKIPPED / mocked ping.
Left: QA PASS and merge; George adds `GRANTS_GOV_API_KEY` repo secret if not already set.
Decisions: none new (D-055 Cursor lane; D-030 never log the key).
