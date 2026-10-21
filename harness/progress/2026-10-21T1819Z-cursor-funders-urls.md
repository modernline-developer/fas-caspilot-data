# Funders & Donors 2/4: website and RSS fields (issue #503)

- Migration 20261021191000_funder_urls.sql adds `website_url` and optional `rss_url` to `funder` (http(s) only, at most 500 characters, enforced by check constraints).
- The form gains both fields and validates them (`isWebUrl`: refuses javascript:, mailto: and relative addresses); the list links the website out.
- Evidence: lib/funders/funder.test.ts. Next: CSV import, then the daily watch.
- QA follow-up: URLs are stored as `new URL(v).href` (lower-case scheme and host, so the DB check passes), the 500-character limit is checked after normalising, and credentials, localhost, private and literal-IP hosts are refused at save time. The long FIELDS line is split.
