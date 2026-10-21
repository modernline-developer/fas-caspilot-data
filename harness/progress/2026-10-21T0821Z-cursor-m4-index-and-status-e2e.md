# 2026-10-21T0821Z — M4 index IF NOT EXISTS + status-pages e2e base URL

- Branch cursor/m4-index-and-status-e2e-cf30 (follow-up to #474, merged as f2bcee2).
- supabase/migrations/20261020203000_m4_episodes_anchor_date_index.sql: `CREATE INDEX IF NOT EXISTS`; filename and version unchanged. Guard test lib/dashboard/anchor-date-index.test.ts (same style as lib/need-score/config.test.ts).
- playwright.config.ts: baseURL from PLAYWRIGHT_BASE_URL (default http://127.0.0.1:3000); the local webServer starts only when it is unset, so tests/e2e/status-pages.spec.ts can run against a preview.
