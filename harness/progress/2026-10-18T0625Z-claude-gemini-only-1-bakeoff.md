## 2026-10-18 06:25 (UTC) — Claude Code (cloud, Engineer) — F-508: Gemini only, part 1 of 3 (bake-off + D-003 amendment)
Did:
- George (2026-10-18, in chat): "Let's get rid of the Gemma model and just use Gemini." Recorded as a D-003 amendment in `harness/DECISIONS.md` (appended; earlier text untouched).
- `lib/strategy/bakeoff.ts`: Gemini only. No provider loop, no `forceProvider`, no `leader()`; `CALL_CAP` 20 → 10 (5 opportunities × 2 rounds); a 402/429 stops the remaining runs. The report now has one `gemini` summary with the model name(s) seen, so a future `GEMINI_MODEL` change can be compared with the last report.
- `scripts/llm-bakeoff.mjs`: header and console lines for Gemini only. Tests: `lib/strategy/bakeoff.test.ts`.
State: lint, typecheck, unit tests green; `pnpm gate` green. No live LLM call, no `pnpm eval:llm`.
Left:
- Part 2 (`claude/gemini-only-2-app`, stacked): `generateJson` Gemini only, `callOpenRouter` and the OpenRouter env/docs gone.
- Part 3 (`claude/gemini-only-3-cleanup`, stacked): delete the free-tier guard and the quota-store client.
- On this part alone the bake-off still calls `generateJson`, which falls back to OpenRouter until part 2 merges; nobody runs the eval in between.
Decisions: D-003 amendment (Gemini only), George, 2026-10-18.
