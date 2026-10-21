## 2026-10-18 06:51 (UTC) — Claude Code (cloud, Engineer) — F-210: page the last three reads #355 left under the 1000-row cap
Did:
- Stacked on #355 (`claude/f210-row-cap-rest`, `gateBase` set per D-032). Each read below pages with `fetchAll` after a unique-column order; columns and filters unchanged.
  - `lib/grants/match-query.ts` `awardLines`: `award_history` by listing, `.order('id')`. Paged fully instead of lowering the limit: the panel shows the count and median, so a capped read would understate the count and skew the median with no sign of it. `.limit(2000)` is gone (the server never honoured it past 1000).
  - `lib/grants/digest-http.ts` `DigestHttp.rows`: `match_result` by org + config, `.order('id')` (same shape as `MatchQuery.list`).
  - `lib/staff/todo.ts` `Todo.load`: `m3_never_started` (`started_within_window = false`), `.order('application_id')`. A failed page still drops only this read (`read` logs and returns null).
- Tests: 3 cases in `lib/db/row-cap-more.test.ts` (2,001 rows against the capped fake; each fails without its fix). `lib/grants/digest-http.test.ts` stub learns `order`/`range`.

State: lint, typecheck, unit tests green; `pnpm gate` green.
Left:
- Still unpaged, by short id list: `lib/grants/award-abstract.ts`, `lib/strategy/winners.ts` (see the #355 entry).
Decisions: none.
