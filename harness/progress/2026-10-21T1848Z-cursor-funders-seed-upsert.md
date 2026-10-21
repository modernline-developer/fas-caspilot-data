# Funders seed: upsert (issue #503, follow-up to #513)
- `scripts/funders-seed.mjs` upserts funders on `org_id,name_key` (the unique key kept from closed #510 in #516), so a re-run updates rows instead of failing on the unique key. Blank or null fields are left out of the upserted row, so an existing value is kept (COALESCE semantics, per QA). Strategies are still replaced.
- JSON input only (FUNDERS_JSON / STRATEGIES_JSON or args), per #513.
- Synthetic fixtures only (tests mock the client). The script has not been run against any hosted database.
