## 2026-10-20 (UTC) — Cursor — Docs-only CI skips Markdown only (Fixes #74)
Did: the docs-only fast path in `.github/workflows/ci.yml` no longer treats every file under `docs/` as docs-only. The skip pattern is `^docs/.*\.md$|\.md$`, so a mockup, HTML, image, or script under `docs/` runs Supabase, `test:db`, and e2e. Markdown anywhere still skips those steps. Pushes to main still run everything.
Checked: `scripts/ci-docs-only.test.mjs` reads the pattern from the workflow. Smoke green (1214).
Left: none.
