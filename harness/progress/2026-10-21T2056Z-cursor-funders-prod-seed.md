# 2026-10-21T2056Z — funders seed can target fas-prod only when the flag and both URLs match

- Branch cursor/funders-prod-seed.
- `pnpm funders:seed` still refuses every hosted database unless `--target-project` is the fas-prod ref and both `SUPABASE_URL` and `SUPABASE_DB_URL` are that same project. `--dry-run` prints funder, funder-strategy, and general-strategy counts and writes nothing.
- The write is one psql transaction. Funders upsert on `(org_id, name_key)`. Blank fields stay NULL so a re-run keeps the stored value. Any error stops before COMMIT. Text containing "advance", or the retired product name, is refused and the file text is not printed.
- Migrations were not applied. The load was not run. Real JSON stays outside the repo.
