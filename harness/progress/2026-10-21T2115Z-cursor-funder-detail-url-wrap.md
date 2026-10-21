# Funder detail: long URLs wrap at 375px (issue #503 QA)

- QA: on /staff/funders/[slug] the website link didn't wrap, so a long URL made the page 18px too wide at 375px.
- Fix (function only, no restyle under the design hold): `WRAP = "break-words [overflow-wrap:anywhere]"` (lib/funders/wrap.ts) on the Info card (contact, website, notes), the Latest website updates card, and the Strategy card (summary, markdown links, source doc). The parent Stack already has `min-w-0` on its children. The page shows no RSS or email field of its own; contact is covered by the Info card.
- Evidence: lib/funders/wrap.test.tsx. Not checked in a browser at 375px.
