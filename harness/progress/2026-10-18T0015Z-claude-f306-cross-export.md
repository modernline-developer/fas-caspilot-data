## 2026-10-18 00:15 (UTC) — Claude Code (cloud, Engineer) — F-306: complementary suppression across county and statewide outputs (QA audit 2026-10-18)
Did:
- **Leak confirmed.** A county grant packet and the statewide packet of the same quarter could be subtracted. Synthetic example: Salt Lake 30 closed (24 completed), Iron 8 (5). The statewide packet said "(29 of 38)" and the Salt Lake packet "(24 of 30)", so Iron's hidden 5 of 8 followed. F-303c aggregate count totals had the same gap (statewide 46 families − Salt Lake 40 = Iron 6).
- **Fix:** `countyHidden` in `lib/metrics/suppress.ts` runs `suppressTable` over one row per county, with the statewide total shown. Rows with no county count as a row of their own. A county's count is hidden when it is under 11, or when it is the next-smallest county protecting the only hidden one.
  - Used by `aggregateTotals` for county views (packets and the Team dashboard county filter). `AggregateLine.complementary` is new, and the packet writes `hidden` for it.
  - Used by `lib/packets/cross-scope.ts` for M4 in county packets. It reads every county's episodes for the quarter. When the rows fail to load, M4 is hidden (fail closed).
  - The M4 sentence no longer says "Fewer than 11 cases closed" when 11 or more closed.
- Tests: `lib/packets/cross-scope.test.ts` covers the worked example, the 3-county case and fail closed. It also checks that `PacketQuery.load` reads statewide episodes only for county packets, and covers aggregates.

State: lint, typecheck, unit tests and `pnpm gate` green. Branch `claude/f306-cross-export` off main 7bba1c9.
Left: not changed and flagged for a decision:
- (1) "(12 of 13)" shows a non-completion count under 11 (closed − completed) inside one output.
- (2) The M4 band rates in a county packet's picture stay. They are rates, not counts.
- (3) The Team dashboard's suppressed cell still reads "n<11" for a complementary hide. That is staff-only UI.
- (4) Dollar aggregates are not suppressed (not counts).
Decisions: none new (applies PRIVACY rule 4 across outputs).
