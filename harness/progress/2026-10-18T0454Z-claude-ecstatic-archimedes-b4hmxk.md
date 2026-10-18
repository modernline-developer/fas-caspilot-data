## 2026-10-18 04:54 (UTC) — Claude Code (cloud, Engineer) — F-508i: live bake-off run, and a 60 s model limit for strategy drafts
Did:
- **Timeout fix.** `lib/strategy/generate.ts`: `generateDraft` passes `timeoutMs: STRATEGY_TIMEOUT_MS` (60 s) on both rounds instead of the shared 30 s default. Two earlier live runs today failed mostly on timeouts: Gemini 3.8 Flash thinks before answering, and a full snapshot takes it 25–59 s. Worst case 2 rounds × 2 providers × 60 s = 240 s, inside Vercel's 300 s function limit. Test: `lib/strategy/strategy.test.ts` checks `timeoutMs` on both calls.
- **Live bake-off** (`LLM_EVAL=1 OPENROUTER_MODEL=nvidia/nemotron-3-super-120b-a12b:free pnpm eval:llm`): report `harness/audits/llm-bakeoff-2026-10-18.{md,json}` plus 10 drafts.
  - Gemini: 5/5 schema-valid, 5 DRAFT, citation accuracy 100% (58/58), 0 copy hits, 14 inferences separated / 0 misplaced, mean 42.7 s.
  - OpenRouter (Nemotron): 2/5 schema-valid, 0 DRAFT, 89.5% (17/19), 3 timeouts at 60 s, mean 38.2 s.
  - Automatic leader: **gemini**. D-003 bake-off note added to `harness/DECISIONS.md`. Gemini stays primary; nothing switches.
- Why Nemotron: `google/gemma-4-31b-it:free` (the app default since #344) answered 429 "temporarily rate-limited upstream" on every probe this morning (OpenRouter's shared free pool, not our key). The app default is unchanged.
- The bake-off outputs are listed in `harness/generated-files.json` (D-012).

State: lint, typecheck, unit tests (1138) green. Supersedes #337 (record of the failed 2026-10-17 run).
Left:
- QA: score the 10 drafts with `harness/audits/llm-bakeoff-rubric.md` (the rubric mean only decides on a citation tie; here citation accuracy decided).
- Gemini's slowest draft took 59 s, just under the 60 s limit. If production drafts time out, raise `STRATEGY_TIMEOUT_MS` and set the strategy route's `maxDuration` together.
- The fallback model: the free Gemma pool is often rate-limited and Nemotron is slow; which free model backs Gemini is George's call (D-003).
Decisions: D-003 note (bake-off result), no new D-number.
