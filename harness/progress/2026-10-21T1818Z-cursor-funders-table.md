# Funders & Donors 1: funder table, form and home card (issue #503)

- Migration 20261021190000_funder.sql: `funder` (name, type individual/family/business/foundation, contact, status prospect/asked/pledged/given, last gift amount and date, notes, org_id, timestamps); RLS enabled and forced, same org-scoped admin/staff pattern as pipeline_status, admin-only delete. No seed rows.
- /staff/funders: list plus add/edit form (existing Card/Input/Label/Button); POST /api/staff/funders validates again server-side. Home card "Funders & Donors": liked/saved (prospects) and in progress (asked or pledged); empty state when none.
- Evidence: lib/funders/funder.test.ts (validation, card, route); tests/db/funder.test.ts (RLS per role; needs local Supabase, not run here). Next: website/RSS fields, CSV import, daily watch.
- QA follow-up: the breadcrumb map in lib/shell/nav.ts is split into short lines. The funder migration is idempotent: `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and `DROP POLICY IF EXISTS` before each `CREATE POLICY`. board_viewer still has no funder policy, so no access. Merged #507 (which carries the #505 fix).
