# Funders seed: upsert (issue #503, follow-up to #513)
- `scripts/funders-seed.mjs` now upserts funders on `org_id,name_key` (the same key as the CSV import from #510), so a re-run updates rows instead of failing on the unique key. Strategies are still replaced.
- This is a separate PR so #513 keeps its QA'd head. It also merges the latest stack (#505–#512 QA fixes); this PR's own change is commit a64f59a.
- Synthetic fixtures only. The script has not been run against any hosted database.
