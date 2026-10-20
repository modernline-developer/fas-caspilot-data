# 2026-10-18 10:18 (UTC) — Cloud Agent — audit: trim stale harness docs drift

Did: Verified three audit claims across the repo and performed subtractions:
1. AGENTS.md line 48: removed `lib/metrics/` and `lib/grants/` from "Not in the repo yet" list (both directories now exist per `ls -la /workspace/lib/`), kept `supabase/functions/` only (verified absent).
2. docs/PROGRESS_CHECKLIST.md: SKIPPED deletion — file is actively referenced in `lib/branding.test.ts` (test validates its header), `harness/progress.md` (multiple progress entries), and `harness/DECISIONS.md` (D-029).
3. harness/DECISION_MEMOS.md: SKIPPED deletion — file contains actual decision memo content (25KB, D-001 to D-010 memos in full), not just an 8-line header; referenced in `harness/progress.md`.

Smoke check: `pnpm install && pnpm lint && pnpm typecheck && pnpm test` all pass (153 test files, 1207 tests).

Left: none.
