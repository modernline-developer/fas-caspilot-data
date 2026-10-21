## 2026-10-18 06:14 (UTC) — Claude Code (cloud, Engineer) — F-508: plain-language numbers in strategy drafts
Did:
- QA on #351 scored Gemini 3/5 on plain language: rates came out as "0.675" and money as "1520 dollars". Picked option (a): the prompt shows a display string beside each value, and the checker accepts that rendering.
  - `lib/strategy/citations.ts`: `displayValue` (fraction rates → "67.5%", money keys or a "(USD)" metric → "$1,520", unit `percent` → "12.4%", years as written). `matchesValue`: a written number must be the stored value, or its percent form for a fraction, rounded to the written number's own decimals. The old 0.5 / 0.5% slack is gone, so 67% no longer passes for 0.675 (nor 12.5% for 12.4). `matches` also accepts a number written in the cited fact's label or vintage, which fixes the "12 months" false positive on m4.
  - `lib/strategy/generate.ts`: `buildPrompt` adds `display` per fact (the stored snapshot is unchanged); one SYSTEM line tells the model to write numbers as displayed.
  - Tests in `lib/strategy/strategy.test.ts`: display strings, each equivalence (0.675 ↔ 67.5%, 1520 ↔ $1,520), different numbers rejected (67%, 0.67, 6.75%, $1,500, $1,525, $15.20), and the "12 months" label case, only for the fact that carries the label.
- Why not (b): reformatting model prose at display time would show text that differs from what was stored and checked, and `lib/application` reuses the same claims.

State: lint, typecheck, unit tests (1143) green. No live LLM call; adapters mocked.
Left:
- The stricter matcher is shared with `lib/application` and `lib/strategy/winners.ts`. A model that rounds big amounts ("$1.23 million" for 1,234,567) is now rejected and gets one retry, as before. Watch the next bake-off's citation accuracy.
- QA: re-score plain language on a fresh draft once this merges.
- `view.ts` `factValue` still formats chips on its own (e.g. m5 shows "value 1,450"); moving it onto `displayValue` is a small follow-up.
Decisions: none.
