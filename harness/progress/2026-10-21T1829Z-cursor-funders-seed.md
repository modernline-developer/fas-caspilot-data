# Funders & Donors 6: seed script (issue #503)

- `pnpm funders:seed <funders.csv> <strategies.json> --org <uuid> [--dry-run]` (scripts/funders-seed.mjs + lib/funders/seed.ts). All-or-nothing parse; errors name the row and field, never the text.
- Safety: refuses any non-local SUPABASE_URL (no override), and refuses input files inside the repo except tests/fixtures. Real FAS strategy text and EINs stay outside the repo; fixtures are fictional.
- Evidence: lib/funders/seed.test.ts (parsing, args, path and host guards, dry run). Not run against any database.
