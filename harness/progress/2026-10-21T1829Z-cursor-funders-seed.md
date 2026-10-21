# Funders & Donors 6: seed script (issue #503)

- `pnpm funders:seed [funders.json] [strategies.json] --org <uuid> [--dry-run]`, paths from args or FUNDERS_JSON / STRATEGIES_JSON (scripts/funders-seed.mjs + lib/funders/seed.ts). JSON only (CSV removed with #510). All-or-nothing parse; errors name the entry and field, never the text.
- Shapes: funders.json is an array of {slug, name, type, website_url, rss_url, contact, notes, source}; strategies.json is {general, funders: [{slug, name, summary, sections, rank, recommended_action, source_doc}]}. Migration 20261021194000 adds funder.source and funder_strategies.rank / recommended_action (idempotent).
- Safety: refuses any non-local SUPABASE_URL (no override), and refuses input files inside the repo except tests/fixtures. Real FAS data stays outside the repo; fixtures are fictional.
- Evidence: lib/funders/seed.test.ts (parsing, args/env, path and host guards, dry run). Not run against any database.
