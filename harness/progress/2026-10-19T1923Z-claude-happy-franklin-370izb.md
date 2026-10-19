## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — Nightly audit drops the Cursor $60 cap (Refs F-601, D-048)
George removed the `CURSOR_ADMIN_API_KEY` secret and added `OPENROUTER_API_KEY`, then said he no longer pays for Cursor. A dispatched audit run on main (39307562254) was GREEN: OpenRouter $0.00 of $25, Cursor SKIPPED. Closed #387 (Cursor HTTP 401) by hand, since a skipped reader keeps its issue open.
Did: removed `readCursorSpend`, `CURSOR_MAX_PAGES`, `CAPS_USD.cursor` and `CURSOR_ADMIN_API_KEY` (from `API_KEYS` and the workflow env); `checkCostCaps` reads OpenRouter + the Supabase plan skip. The Cursor tests were replaced by one test showing no Cursor request or line even with a Cursor key set. Updated `harness/NIGHTLY_AUDIT.md` and D-009, and added D-048.
Decisions: D-048.
