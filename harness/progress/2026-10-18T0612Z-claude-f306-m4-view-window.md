## 2026-10-18 06:12 (UTC) — Claude Code (cloud, Engineer) — F-306: the SQL M4 shared view over 12 months with the complement rule
Closes the "Left" item of `2026-10-18T0050Z-claude-f306-complement.md`: `m4_completion_by_income_band_shared` was all-time with no complement rule.

Did:
- **Migration** `supabase/migrations/20261018060000_f306_m4_shared_window_complement.sql` (forward-only, `CREATE OR REPLACE VIEW`):
  - New trailing column `period` (`2026-Q3`): the window end, in the same string the dashboard filters carry. The window is that quarter and the three before it (`M4_QUARTERS = 4`), bucketed by the quarter of `anchor_date` as `quarterOf()` does. Callers select a window with `.eq('period', '2026-Q3')`. A period appears when its window has rows; episodes with no `anchor_date` count in no window.
  - Why a column, not a function: no other shared view takes a parameter, every app caller selects by period string, and a view keeps the existing grants and `security_invoker` RLS.
  - Complement rule: `closed − completed` of 1–10 hides both counts and the rate; the same test on the window total decides whether the total counts as shown.
  - Complementary suppression per count column, ranked over the cells the two rules left shown (one pass equals `suppressTable`'s loop: hiding a cell in one column never changes another column's hidden count).
  - Existing columns, types and grants are unchanged; `security_invoker` stays on.
- **DB test** `tests/db/metrics-views.test.ts`:
  - The every-org check now compares each org and each window with `compute.m4` (`suppressTable` with `pairs: [['completed','closed']]`) over the same 4 quarters, and checks the view's period set.
  - Fixture org F306: episodes now have session dates (2026-Q3), plus 5 band-a episodes that did not complete in 2025-Q4. 12 months to 2026-Q3: band a 30 of 35 hidden by the complement rule, b 25/25 shown, c hidden. 12 months to 2026-Q4: a 30/30 shown, b complementary, c hidden (the old expectation).
  - The generic M4 check asserts every shown pair passes `pairShown` and `period` is `YYYY-Qn`.

Verified locally (no Supabase CLI in this shell, so a throwaway Postgres 16 with a stub `m4_m5_m6_episodes` table): the migration applies, and a randomized comparison (300 synthetic orgs × 3 seeds, ~1,000–2,000 shown cells and 150–330 complementary cells per run) matched `compute.m4` per org and window exactly. The F306 fixture gives the rows the test expects. The temporary check is not committed.

State: lint, typecheck, unit tests green. `pnpm test:db` (including `rls_guard_violations()`) runs in CI.
Left:
- Apply the migration to fas-dev after merge.
- No app output reads this view yet (tests only); the M6 shared view stays all-time, as the app's M6 is per quarter.
Decisions: none new.
