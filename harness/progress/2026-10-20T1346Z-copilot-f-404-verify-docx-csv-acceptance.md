## 2026-10-20 13:46 (UTC) — Copilot — F-404 DOCX and CSV acceptance checks
Did: expanded the F-404 unit test to inject a day-level date, case-level field, and count under 11 in a figure, then assert both DOCX text and CSV are caught by the export privacy scan and the packet assertion rejects the fixture.
Checked: focused packet tests passed (15 passed, 1 skipped); `pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test` passed (1,219 passed, 1 skipped). The local open test skips when LibreOffice/poppler are unavailable.
Left: Google Docs import remains a manual QA check; the existing automated open test uses LibreOffice as a Word-processor stand-in. Did not change feature status or PDF behavior.
