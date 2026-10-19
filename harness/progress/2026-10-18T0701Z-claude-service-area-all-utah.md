## 2026-10-18 07:01 (UTC) — Claude Code (cloud, Engineer) — F-211 (DS-06a2 follow-up): FAS serves all 29 Utah counties (D-043)
Did:
- George, 2026-10-18: "we want to serve all of utah". Migration `20261018060000_f211_service_area_all_utah.sql` inserts every Utah `geo_county` row into `fas_service_county` (idempotent, `ON CONFLICT DO NOTHING`; columns and RLS unchanged). `supabase/seed.sql` drops its 5-fips placeholder insert.
- Packets: the board packet reads the service area from `fas_service_county` (the configured list, readable by every signed-in role, instead of the counties that happen to have cases) and says "FAS serves all 29 Utah counties (statewide)." and figure "All 29 Utah counties (statewide)" instead of 29 names (`serviceArea` in `lib/packets/model.ts`). Glossary wording in `lib/packets/words.ts` updated.
- Strategy snapshot: `loadServiceIndicators` now pages with `fetchAll` (29 counties × court FY rows passes the 1000-row cap and would have dropped vintages).
- Grants fixture `FAS_PROFILE_SYNTHETIC`: name "Synthetic test org" (no FAS facts claimed), service area all 29 counties.
- D-043 in `harness/DECISIONS.md` (D-042 reserved for the need-score PR in flight).
State: lint, typecheck, unit tests (1141) green; `pnpm test:db` green locally (996, incl. new `tests/db/service-area.test.ts`; `rls.test.ts` frees 49001 for its insert probes and restores it); e2e map/board/packets/layout-parity green locally (41) after updating `tests/e2e/map.spec.ts` to the 29-county service area.
Evidence: `lib/packets/packets.test.ts` (statewide sentence), `lib/db/row-cap.test.ts` (service indicators past the cap), `lib/grants/eligibility.test.ts` (fixture), `tests/db/service-area.test.ts`.
Left: design follow-up — with every county served, the need map's FAS badge, outline and "Show FAS counties only" switch mark all 29 and carry no information; `docs/ARCHITECTURE.md` still says the list is synthetic until FAS provides it (docs are read-only for this packet). Strategy snapshots now carry indicators for all 29 counties (about 6 per county); watch prompt size and the 60 s model limit.
Decisions: D-043.

Update 2026-10-19: merged main after #370, #372, #366 and #355 landed. Kept the D-043 service-area read in `lib/packets/query.ts` (the #355 case-row read it replaced is gone with its unused import) and rewrote the #355 row-cap test to assert the statewide sentence from `fas_service_county`.
