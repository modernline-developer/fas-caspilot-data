## 2026-10-18 06:31 (UTC) — Claude Code (cloud, Engineer) — F-507: real Utah funder watchlist for the ProPublica 990-PF ingest
Did:
- `lib/ingest/propublica-http.ts`: `FUNDER_WATCHLIST` held 5 synthetic placeholder names, so the live quarterly run on 2026-10-18 (ingest run `754fd615…`) loaded 0 rows. It is now 19 Utah private foundations, keyed by EIN in `UTAH_FUNDERS` (exact lookup, no name matching). George approved replacing the list in chat (2026-10-18) and asked for Utah foundations to be researched and added.
- How the list was built: each candidate was looked up on ProPublica Nonprofit Explorer. Only 990-PF filers are kept, because the ingest reads only 990-PF years. Dropped:
  - 990 filers (load no rows): Larry H. Miller Charities, The Community Foundation of Utah, Huntsman Cancer Foundation. The Larry H. Miller and Gail Miller Family Foundation is the family's 990-PF and is kept.
  - Not in ProPublica: Utah Women's Giving Circle, Kahlert, Rosenblatt.
  - Very small, inactive or the wrong match: Ray Quinney & Nebeker ($15k a year), Dumke (last filing 2019), Casteel, Michel.
- Live dry run (`ProPublica.lookup` + `toAwardHistoryRows`, no DB writes): all 19 EINs resolve to the named foundation; 57 rows (2021–2023 990-PF years).
- Tests: `lib/ingest/propublica-http.test.ts`: a new case for the watchlist (19 valid, unique EINs), and the merge test's expectation updated (placeholder names in the stub no longer dedupe against the watchlist).

State: lint, typecheck, unit tests green.
Left:
- After merge and deploy, run the `propublica-quarterly` workflow in n8n once and confirm about 57 rows.
- Hand-entered funders (`foundation_manual` and `foundation_csv` opportunities) are still merged in, so FAS can add more without code.
Decisions: George's approval of the real funder list (2026-10-18, in chat); no new D-number.
