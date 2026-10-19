## 2026-10-18 06:30 (UTC) — Claude Code (cloud, Engineer) — F-508: Gemini only, part 2 of 3 (app LLM path)
Did:
- `lib/llm/index.ts`: `generateJson` calls Gemini only (D-003 amendment, George 2026-10-18). No OpenRouter step, no guard, no quota store, no `forceProvider` (with one provider the eval hook has nothing to choose; the bake-off calls `generateJson` as is since part 1). A timeout, 4xx/5xx, network error, invalid JSON or schema miss is one clean `LlmError` after one call; 400/401/403 still log as a config error.
- `lib/llm/index.test.ts`: fallback tests become "LlmError after one call, nothing else called" tests (429/500/503, invalid JSON, schema miss, network, timeout, config error, missing key, no secret in the error); the fence test now runs on Gemini output.
- `lib/llm/guard.test.ts`, `lib/llm/quota-store.test.ts`: the tests that drove OpenRouter through `generateJson` go with the fallback; the pure helper tests stay until part 3 deletes the code.
- `lib/strategy/generate.ts`: `STRATEGY_TIMEOUT_MS` comment: worst case now 2 rounds × 60 s = 120 s. Strategy drafts still end `failed` (never crash) on an `LlmError` (existing tests in `lib/strategy/strategy.test.ts`).
- `docs/ARCHITECTURE.md`: AI drafts row says Gemini only.
State: lint, typecheck, unit tests green; `pnpm gate` green against part 1 (D-032). No live LLM call.
Left:
- Part 3 (`claude/gemini-only-3-cleanup`): delete `lib/llm/guard.ts`, `lib/llm/quota-store.ts` and their tests, `callOpenRouter`/`DEFAULT_OPENROUTER_MODEL`/`openRouterModel`, the OpenRouter env lines in `.env.example`; the application writer's quota stop moves to a Gemini 429 (until then it cannot trigger: it needed an OpenRouter attempt).
Decisions: none new (D-003 amendment is in part 1).
