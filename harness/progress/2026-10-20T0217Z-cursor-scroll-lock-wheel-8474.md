## 2026-10-20 (UTC) — Cursor — Sheet scroll lock is a real scroll (Fixes #55)
Did: the mobile nav test at 375px no longer treats `data-scroll-locked` or `overflow: hidden` as proof. It first scrolls the page (after making the document tall enough), returns to the top, opens the sheet, sends a wheel event, and asserts `window.scrollY` stays 0. The extra height is cleared before the open-sheet screenshot.
Checked: `pnpm exec playwright test tests/e2e/shell.spec.ts -g "role nav, mobile sheet"` passed. Smoke green (1211).
Left: none.
