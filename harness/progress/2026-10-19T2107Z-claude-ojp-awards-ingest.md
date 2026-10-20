## 2026-10-19 (UTC) — Claude Code (cloud, build lead) — #386: ojp_awards "no success within on request cadence" (Refs F-506)
Debugged on fas-dev (read-only): `ojp_awards` has no ingest_run at all, `award_abstract` is empty, and nothing in the app or n8n calls `POST /api/grants/award-abstracts` (6 DOJ/OJP awards are stored and would qualify).
Found two bugs:
1. `AwardAbstracts.forOpportunity` closed its runs `ok` but never bumped `source_registry.last_success_at` (every other ingest does), so even a successful request left the source "never succeeded". Fixed: each finished run bumps its source; DB test checks both `ojp_awards` and `usaspending`.
2. The nightly audit had no "on request" cadence, so it fell back to annual and flagged a never-requested source as stale. Fixed: "on request" sources are judged only on failed requests (one in 24h YELLOW, two nights RED); unit test added.
Wired (George chose option (a), 2026-10-19): "Draft strategy" first calls `AwardAbstracts.beforeDraft` (service role; 30-day cache; capped at 20 s; never fails or blocks the draft; skipped with the fake LLM in e2e). Winner profiles are still uncalled (not in scope).
Tests: unit (audit + award-abstract) and `pnpm test:db` 1031/1031 against local Supabase.
Decisions: none new.
