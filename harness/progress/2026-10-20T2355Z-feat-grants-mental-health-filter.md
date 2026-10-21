# feat/grants-mental-health-filter: Mental health filter on grant matches

- George, 2026-10-20: wants to see mental-health-related grants on the grant matches page.
- `lib/grants/topics.ts`: `isMentalHealth(title, description)` reads the opportunity's own title and description for mental health, behavioral health, therapy, counseling, psychotherapy, psychiatric, psychological, trauma, suicide, emotional wellbeing. It reuses `hasTheme`, so physical therapy, financial counseling and trauma-center senses do not count. `parseTopic` reads `?topic=`.
- `lib/grants/match-query.ts`: the match list selects `opportunity.description` and sets `mentalHealth` on each row. No stored value changes and nothing is scored differently.
- `app/(app)/staff/grants/matches/page.tsx`: "All grants" / "Mental health" chips with counts; `?topic=mental-health` filters the list; an empty state when none match.
- `lib/grants/topics.test.ts`: keyword hits, the excluded senses, and the query parse.
- Local check (synthetic org, 237 public Grants.gov opportunities ingested locally): 29 tagged mental health. A few are loose hits where "trauma" or "psychological" appears in a long description (Alzheimer's, NCI cancer centers, World Trade Center Health Program). Tightening idea: loose words in the title only; strong phrases in the description.
- Not done: no e2e test for the filter; the matching rules in use are still the `v0-synthetic-test` config (approval is George's).
