# Funders & Donors 5: detail pages and strategies (issue #503)

- Migration 20261021193000_funder_slug_strategies.sql: `funder.slug` (set by a trigger from name + id prefix, unique per org) and `funder_strategies` (org_id, funder_id or null for the general strategy, summary, sections jsonb [{heading, body_markdown}], source_doc, updated_at); RLS forced, grants-table pattern.
- /staff/funders/<slug>: info, latest watched website updates, Strategy section. /staff/funders/strategy: the general strategy. Card and list names link to the detail page.
- Markdown is parsed by lib/markdown/safe.ts into a tree rendered as React text nodes (no raw HTML, http(s)/mailto links only). Evidence: lib/markdown/safe.test.ts, lib/funders/detail.test.ts, tests/db/funder.test.ts. Next: seed script.
- QA follow-up: the 340-char line in funders/page.tsx is split (lastGift helper, multi-line header and try). Composite FK (funder_id, org_id) → funder(id, org_id) on funder_strategies, with a cross-org DB test. Merged #511 (no rebase).
