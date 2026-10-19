## 2026-10-18 06:35 (UTC) — Claude Code (cloud, Engineer) — F-508: Gemini only, part 3 of 3 (delete the OpenRouter-only code)
Did:
- Deleted `lib/llm/guard.ts` (free-tier guard, F-508a1 #227), `lib/llm/quota-store.ts` (durable quota client, F-508a2 #267) and their tests; dead since part 2.
- `lib/llm/providers.ts`: `callOpenRouter`, `DEFAULT_OPENROUTER_MODEL`, `openRouterModel` and the retry headers gone; `Provider` is `'gemini'`.
- `lib/application/generate.ts`: the quota stop is now a Gemini 429 (it needed an OpenRouter attempt before); message "AI limit reached, try again later" (a Gemini 429 can be a per-minute limit, so "tomorrow" was wrong). Any other Gemini failure leaves sections to edit (new test).
- `lib/strategy/view.ts`: kept the "OpenRouter" footer label for drafts stored before today, so old rows are not mislabelled as Gemini (test added).
- Test fixtures in `lib/strategy/*.test.ts` and `lib/application/application.test.ts` use Gemini-only `LlmError`s.
- `.env.example`: `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_RPM_LIMIT`, `OPENROUTER_DAILY_LIMIT` removed.
State: lint, typecheck, unit tests (1114) green; `pnpm gate` green against part 2. `grep -ri openrouter lib app` finds only the view.ts label.
Left:
- The `llm_quota` table and `llm_reserve` function (migration 20261016050000) are unused now; not dropped here. A later forward-only migration can drop both, together with `tests/db/llm-quota.test.ts` (kept: it still checks RLS on a live table).
- George can delete the `OPENROUTER_API_KEY` (and any `OPENROUTER_*`) Vercel env var after the train merges.
Decisions: none new.
