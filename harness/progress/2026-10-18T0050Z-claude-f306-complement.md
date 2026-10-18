## 2026-10-18 00:50 (UTC) — Claude Code (cloud, Engineer) — F-306/F-304: M4 over 12 months, plus the complement rule for "(x of y)" pairs
George's decisions (2026-10-18, in chat via the coordinator):
- **Complement rule.** In "(12 of 13)", the 1 who did not complete is a count too. A pair prints only when whole − part is 0 or at least 11. At 1–10 the counts and the rate are hidden.
- **Option (b).** M4 counts a rolling 12 months (the selected quarter plus the three before it) so its cells can reach 11.

Measured before the window change: the rule alone hid every M4 cell and total on `supabase/seed.sql`, and nearly all of M4 on the F-103 seed.

Did:
- **Rule in one place.** `lib/metrics/suppress.ts`:
  - New helpers: `complementHidden`, `pairShown`.
  - `suppressTable` takes a new `pairs` option. A row or total whose complement is 1–10 hides both counts and the rate. Complementary suppression then repeats until no count column has exactly one hidden cell under a shown total.
  - Without `pairs`, the result is unchanged.
  - `countyHidden` passes `pairs` through.
  - `compute.m4` and `lib/packets/cross-scope.ts` pass `[['completed','closed']]`.
  - `lib/packets/assert.ts` flags an "(x of y)" whose difference is 1–10 as `small-cell`.
- **12-month window.** `M4_QUARTERS = 4`, `windowLabel` (`12 months to Sep 2026`) and `metricPeriod` in `lib/dashboard/filters.ts`.
  - `MetricsQuery.build` counts M4 over `lastQuarters(period, 4)` and sets its delta to null. Overlapping windows are not compared; the board KPI says "12-month total, not compared with the quarter before".
  - `load` already read those 4 quarters.
  - `CrossScope.load` and `guardCountyM4` use the same 4 quarters.
- **Labels naming the window:**
  - M4 card footer.
  - Board KPI (value text, compare line, hint, footer).
  - Board completion picture (footer and caption).
  - Board sentence ("of cases closed in the 12 months to Sep 2026").
  - Sources paragraph.
  - Staff home tile.
  - Packet M4 figure source and methodology line (CSV and DOCX inherit both).
  - Strategy snapshot label.
  - M4 cell explanations and the glossary.
- **Seed** (`supabase/seed.sql`): 9 + 10 dropped episodes for bands a and b, three quarters back, with no first-session date.
  - Over 12 months, band a is 12 of 23 (shown), c is hidden, b is hidden to protect c, and the total is 25 of 48 (shown).
  - M1, M3, M5, M6 and O1, and their deltas, are unchanged.

Measured (synthetic, after this change):
- **`supabase/seed.sql`** (12 months to the latest quarter): a 12/23 52% shown; b complementary; c n<11; total 25/48 52% shown. All rows are Utah County (49049), so a Utah County packet shows 25 of 48 too; other counties have no rows.
- **F-103 generator** (seed 103; episodes only in 2024). Totals shown: 41/55, 70/99, 103/137, 103/132 and 62/82 (12 months to 2024-Q2, Q3, Q4, 2025-Q1 and Q2). Hidden for 2025-Q3 (33/38).
- **Bands:** every band is hidden in every window (8–10 per band per year did not finish), except band c 11/11 in the window ending 2025-Q3.
- **Counties:** only Salt Lake 35/46 (window ending 2024-Q4) survives in a county output; every other county and window is hidden.

Tests changed, and why:
- **Unit tests.** Their old M4 pairs all had 1–10 who did not complete (25/29, 33/38, 29/38, 24/30), which the rule now hides.
  - `lib/dashboard/metrics-query.test.ts`: now 12/23 and 11/22 (11 did not complete), plus a 12/13 case (hidden) and a 30/30 case (shown). New test for the 4-quarter window boundaries (2025-09-30 out, 2025-10-01 in, 2026-10-01 out) and the label, with no M4 delta.
  - `lib/packets/cross-scope.test.ts`: Salt Lake 30/19, Utah 22/11, Iron 8/5. The Beaver rows moved to 2025-09-30, just outside the window. New Utah 12/13 case.
  - `lib/board/summary.test.ts`, `lib/board/sections.test.ts` and `lib/board/kpis.test.ts`: new wording, window label and M4 compare line.
- **New tests:** helper cases in `lib/metrics/suppress.test.ts`, the assertion in `lib/packets/packets.test.ts`, and labels in `lib/dashboard/filters.test.ts`.
- **DB test** `tests/db/metrics-views.test.ts`: the SQL M4 shared view does not implement the complement rule or the window, so it is compared with `suppressTable` without `pairs` (the rule the view does implement). See Left.
- **E2E tests:** `team-dashboard`, `dashboard`, `board-dashboard` and `visual` expect the new seed numbers (12/23, 25/48, 52%) and the "12 months to …" footers. `tests/golden` is not changed.

State: lint, typecheck and unit tests (1131) green. `test:db` and e2e run in CI; there is no Supabase CLI in this shell.
Left:
- The SQL `m4_completion_by_income_band_shared` view is all-time and has no complement rule. No app output reads it (tests only); it needs a forward-only migration if it is ever published.
- On the F-103 seed, the M4 bands stay hidden even over 12 months. That is a product fact for George, not a bug.
Decisions: the two George decisions (2026-10-18) above; no new D-number.
