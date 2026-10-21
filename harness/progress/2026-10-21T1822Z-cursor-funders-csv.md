# Funders & Donors 3/4: CSV import (issue #503)

- lib/funders/csv.ts: columns name, type, website, contact, notes (header case-insensitive; unknown columns refused). Every row goes through validateFunder; any bad row blocks the whole import, and errors are numbered by file row.
- /staff/funders gains an "Import funders (CSV)" card (template download, preview, import at zero errors); POST /api/staff/funders `{ rows }` validates again and inserts with the caller's org. Nothing seeded; the template row is synthetic.
- Evidence: lib/funders/csv.test.ts. Next: daily website/RSS watch.
- Follow-up: the import is idempotent. Migration 20261021191500_funder_name_key.sql adds a generated `name_key` (trimmed, spaces collapsed, lower case) unique per org, and the import upserts on (org_id, name_key); a name repeated within one file is a row error. Evidence: lib/funders/csv.test.ts (same file imported twice → no duplicates).
