## 2026-10-18 20:39 (UTC) — Claude Code (cloud, Engineer) — F-507: two more Utah funders on the 990-PF watchlist
Did:
- `lib/ingest/propublica-http.ts` `UTAH_FUNDERS`: added Herbert I. and Elsa B. Michael Foundation (87-6122556; trust purposes include prevention of cruelty to children, Utah residents) and Kahlert Foundation (52-1798711; youth and human services, Utah office). Both are 990-PF filers; EINs checked on ProPublica Nonprofit Explorer 2026-10-18. George asked for both in chat, from the Utah funder research list.
- Test: watchlist count 19 → 21 and both names asserted (`lib/ingest/propublica-http.test.ts`).
State: lint, typecheck, unit tests green.
Left:
- Kahlert's own guidelines (5+ years as a Utah 501(c)(3), budget ≥ $1M) came from secondary sources; its site was down on 2026-10-18. Confirm before applying.
- Bamberger (not accepting new grantees) and Daniels Fund (Utah focus is K-12) stay on the list as before; George did not ask to remove them.
Decisions: none.
