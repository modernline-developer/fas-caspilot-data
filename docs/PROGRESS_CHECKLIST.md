# FAS Evidence Progress Checklist

Last updated: 2026-10-21 (AHRF #484–#488, #476 and #451 added from GitHub merge times; #147 closed out; 34/44 unchanged)

## Summary

- **Done:** 34 of 44 features (77%), per gap audit #454.
- **In an open PR:** none. #410, #420, #469, #458, and #472 have merged.
- **Merged, awaiting QA PASS (7):** F-201 (#403 at 49ad9fb; n8n address fix #472 merged), F-403 (#410 merged), F-404 (#455; verification #458 merged), F-501 (#456; key-lapse issue #465 closed), F-505 (#457; issue #459 closed, not merged), F-508 (#353 at da2c67c), F-602 (#409 at ad26d53; #420 and #469 merged).
- **Still with George:** F-604 code is merged (#453 at 31d5466, #445 at 3569647); go-live checklist issue #442 is still open.
- **George only (2):** F-603, F-605.
- **George-gated:** F-505 (turn on sending); F-603 (legal opinion, BAAs); F-604 (real data load); F-605 (board launch).
- **Non-feature merges since gap audit #454 (7):** AHRF #484–#488, mental-health grants filter #476, and `/data-sources` #451 (listed below). No feature row changes.

## Merged since gap audit #454 (UTC merge times from GitHub)

- AHRF citation and methodology section (#475): PR #484, squash-merged at 96a8637, 2026-10-21 02:07:56 UTC.
- Home KPI cards show not-started until applications begin (#480): PR #485, squash-merged at 2b71f66, 2026-10-21 02:08:17 UTC.
- AHRF allowlist, CI guard and local ingest (#477): PR #486, squash-merged at 991b9c6, 2026-10-21 02:28:26 UTC.
- Mental health filter on grant matches: PR #476, squash-merged at 96c259f, 2026-10-21 02:43:17 UTC.
- AHRF exports, grant packets and v2 cross-check (#479): PR #487, squash-merged at 3ea7915, 2026-10-21 05:10:06 UTC.
- Need-map county panel shows AHRF in five sections (#478): PR #488, squash-merged at 9e637dc, 2026-10-21 06:21:37 UTC.
- Public data sources definitions page (`/data-sources`): PR #451, squash-merged at 1f1bd84, 2026-10-21 07:09:04 UTC.

## Design system

- Rename to FAS Evidence: done (PR #28, merged at e20b7a0).
- Deck and PRD are FAS-only: done (PR #34, merged at f989572).
- Design workflow and DS specs: done (PR #32, docs/DESIGN_WORKFLOW.md).
- Design-system v1 source (sources 1/4): done (PR #35). Sources 2/4 screen plan part 1: done (PR #43, merged at 4913fba). Sources 3/4 screen plan part 2: done (PR #44, merged at a6a043b). Sources 4/4 mockups: done (PR #45, merged at 976dcc1; generator PR #46, merged at 96c712b).
- **DS-01a** Tailwind v4 + tokens: done (PR #33, squash-merged at cfab531). QA PASS and DESIGN APPROVED.
- **DS-01b** shadcn base components: done (PR #36, merged at 5a38f52).
- **DS-01c** layout and trust primitives: done (PR #37, merged at 4b59f96).
- DS-02/03/04 spec amendments (adopt DS-01c Page container): done (PR #40, merged at 488bbe6).
- **DS-02a** signed-in app shell (route move, role nav, desktop sidebar/rail, top bar): done (PR #41, squash-merged at 4176aae).
- **DS-02b** mobile menu button and nav sheet (with the sheet-header wordmark; the top-bar wordmark came in #41): done (PR #50, squash-merged at 515e046).
- DS-02 follow-ups (sheet focus-trap, scroll-lock and reduced-motion e2e, hidden nav items, board crumb "Board dashboard"): done (PR #54, squash-merged at 4f14df6, closes #49).
- Docs: checklist DS-02a done, F-601 refresh (PR #51, merged at 1f06fb3).
- Open issue #52: the nightly-audit unit test writes a RED fixture report into the gitignored harness/audits/.
- Docs follow-ups (design workflow refs, progress entries #42–#47, checklist): done (PR #48, merged at 9aae887).
- **DS-03** login: done (PR #56, squash-merged at 7ee6ca0). Page split layout, mapped errors (no raw Supabase text), Show/Hide toggle, 375/1024/1440 e2e and axe.
- DS-03 follow-up issues (open):
  - #57: Forgot password route (the link stays hidden until it exists).
  - #58: DS-03 follow-ups: Example chip, alert title, rate-limit copy (the Example chip and neutral rate-limit copy shipped in #56).
  - #59: after sign-in every role lands on / instead of its home (closed by PR #62).
  - #60: a signed-in user visiting /login sees the form (closed by PR #71).
- **DS-04** 403/404/error and role redirect: done. DS-04a role redirect, real 403 status, session expired (PR #62, squash-merged at 21c693b, closes #59); DS-04b 403, 404 and error pages (PR #64, squash-merged at b69df8b).
- DS-04 follow-up issues:
  - #63: prefix-based route guards so unknown paths can 404 (closed by PR #76).
  - #65: DS-04 design follow-ups (non-blocking; stays open, leftovers tracked in #91).
  - #66: auth hardening: Supabase session cookie isn't HttpOnly or Secure (closed by PR #82).
  - #67: DS-04 QA follow-ups: no-role e2e, parity entries, area names on 403.
- Docs: checklist DS-04 done, follow-ups, next #60 (PR #68, merged at 7291b82).
- CI: per-PR concurrency and docs-only fast path (PR #72, merged at 1f1e7ab).
- Copilot routing, instructions and task packet gates (PR #69, merged at 637d40f).
- Auth: prefix-based route guards so unknown paths 404 (PR #76 merged at 3125135, closes #63).
- #76 follow-up issues (open):
  - #78: breadcrumb shows "FAS Evidence" on encoded URLs like /%61dmin.
  - #79: guard-list check: fail on unguarded top-level routes (closed by PR #81).
- Auth: route guard coverage test (PR #81 by Engineer Bot, squash-merged at 438f7c0, 2026-10-12 21:41:17 UTC, closes #79).
- Auth: HttpOnly, Secure and SameSite=lax session cookies; logout clears them (PR #82, QA PASS and DESIGN APPROVED at 0729e7e, squash-merged at 3ba8f7f, 2026-10-12 21:52:03 UTC, closes #66). #66 done.
- #82 follow-up issues (open):
  - #84: login CSRF and cookie Max-Age.
  - #85: "sign-in unavailable" message.
  - #87: 403 breadcrumb.
- Docs: checklist and progress for #81 and #82, #66 done (PR #88, squash-merged at b4ed683, 2026-10-12 22:02:49 UTC).
- Fix: signed-in error page uses the role-shell content area (PR #90, QA PASS and DESIGN APPROVED at 2f0a13f, squash-merged at d1432ad, 2026-10-12 22:55:30 UTC, refs #65). #65 stays open; its leftovers are tracked in #91, which now includes a loading-skeleton note.
- #77 Copilot pilot: should unblock once main is merged into it (PR #90 landed the error-page layout).
- **DS-06a2** FAS county badge, `Show FAS counties only` (`?fas=1`) filter with empty state, synthetic `fas_service_county` seed, true minus sign: PR #147, squash-merged at 13972b1, 2026-10-14 18:08:48 UTC.

## Decisions

- **D-015** Data-use ruling (FAS-only, grants only): merged (PR #38, at b7c2ec8).
- **D-016** GitHub admin standing permission: merged (PR #39, at 6fc8976).

## Phase 0: Getting ready

- [x] **Done** F-000 Plugin and tool inventory completed: a list of every tool we could use, marked use / maybe / avoid, with any that would send FAS data outside flagged. QA PASS and George approved 2026-10-12 11:20 PM MT; squash-merged PR #98 as feaa7d2.
- [x] **Done** F-001 Open decisions D-001 to D-010 decided: each open question has options and a recommendation, and George's choice is written down. QA PASS and George approved 2026-10-12 11:20 PM MT; squash-merged PR #99 as 9aad6c0.
- [x] **Done** F-002 Phase 2 and 5 data sources verified: each public data source is checked to work, be current and be allowed for our use.
- [x] **Done** F-003 Cursor Cloud environment ready: the building robots can set up and run the app on a fresh computer, with passwords stored safely.

## Phase 1: Foundation

- [x] **Done** F-101 App shell with Supabase Auth and roles: people can sign in and out, and admins, staff and board members each only see the pages meant for them.
- [x] **Done** F-102 Database schema v1 with RLS deny-by-default: the database is built, and each organization can only see its own data; nothing is visible unless a rule allows it.
- [x] **Done** F-103 Synthetic data generator: about 200 realistic fake cases across Utah counties, so we can test without any real people's information.
- [x] **Done** F-104 CI pipeline: Every change is automatically tested and scanned for leaked secrets, and main can't be changed without passing checks.
- [x] **Done** F-105 Preview environments: Every PR gets its own preview site, connected only to the test database with fake data.

## Phase 2: Public data and county need

- [ ] **Awaiting QA** F-201 Source registry, ingest run logging and failure alerts: we keep a record of every data import and get an alert if one fails, with no duplicate data on re-runs. (#403 hardening squash-merged at 49ad9fb, covers #424, #425, #426; n8n alert-address fix #472 merged)
- [x] **Done** F-202 Ingest: Census SAHIE uninsured by county: brings in how many people lack health insurance in each Utah county. QA PASS on #86 (2d44deb) and #92 (5f547d3), plus a live run on fas-dev that loaded all 29 counties.
- [x] **Done** F-203 Ingest: Census SAIPE poverty by county: brings in poverty levels for each Utah county. QA PASS on #105 (af26c70), squash-merged at 6f65d72, plus a live run on fas-dev that loaded all 29 counties (re-run added no duplicates).
- [x] **Done** F-204 Ingest: ACS 5-year denominators: brings in population counts so rates can be calculated fairly. Part 1 PR #109 (squash-merged at abc93bb); QA PASS on part 2 PR #110 (98ff670), squash-merged at a54e1de.
- [x] **Done** F-205 Ingest: HRSA mental health HPSA: brings in which counties have a shortage of mental health providers.
- [x] **Done** F-206 Ingest: CDC PLACES county mental health measures: brings in county-level mental health estimates from the CDC.
- [x] **Done** F-207 Ingest: Utah Courts filings by county (workbook): brings in court case filing counts for each county.
- [x] **Done** F-208 Ingest: VA VetPop2023 county: brings in the number of veterans living in each county.
- [x] **Done** F-209 Data freshness panel: a screen showing how up to date each data source is, with stale ones clearly labeled.
- [x] **Done** F-210 County need score v1 with methodology page: one score per county showing where need is greatest, with a page explaining how it's calculated.
- [x] **Done** F-211 Utah county map explorer: a map of Utah colored by need; click a county to see its numbers and where they came from.

## Phase 3: FAS's own data and results

- [x] **Done** F-301 Spreadsheet upload with mapping and validation: staff can upload a spreadsheet, see any errors row by row, preview it, and undo an upload.
- [x] **Done** F-302 Manual entry forms: staff can type in cases, applications, approvals, services and outcomes one at a time, with every change logged.
- [x] **Done** F-303 Aggregate-only submissions: partners can send just totals for a period instead of individual cases, clearly labeled as totals.
- [x] **Done** F-304 Metrics M1–M6: the six core numbers that show how FAS is doing, filterable by date, county and referral source.
- [x] **Done** F-305 Outcome change metric O1: shows whether people's mental health scores improved after help, on common questionnaires.
- [x] **Done** F-306 Suppression and complementary suppression: small counts (under 11) are hidden in shared views so no one can be identified.

## Phase 4: Dashboards and reports

- [x] **Done** F-401 Team dashboard: one screen for staff with the key numbers, trends, data freshness and grant pipeline, each with its as-of date.
- [x] **Done** F-402 Board dashboard (print-friendly): a plain-language one-page view for the board that prints cleanly.
- [ ] **Awaiting QA** F-403 Evidence packet PDF: a ready-made PDF for grant applications and board packets, with no identifying details. (#410 merged 2026-10-20; status flip pending)
- [ ] **Awaiting QA** F-404 Evidence packet DOCX and CSV appendix: the same packet as an editable Word file plus a spreadsheet of the numbers. (#175, #429 merged, no QA PASS yet; #455; verification #458 merged)

## Phase 5: Grant finding and writing help

- [ ] **Awaiting QA** F-501 Grants.gov opportunity ingest: automatically finds federal grants that match FAS's work. (#176, #204, #382 merged, no QA PASS yet; #456; key-lapse issue #465 closed)
- [x] **Done** F-502 Foundation opportunities: manual entry and CSV import: staff can add private foundation grants by hand or by spreadsheet.
- [x] **Done** F-503 Eligibility filters and flags: checks whether FAS qualifies for each grant and clearly flags any requirement not met.
- [x] **Done** F-504 Fit score and 'How we matched' panel: rates how well each grant fits and explains why in plain terms.
- [ ] **Awaiting QA** F-505 Weekly grant digest: a weekly email of the best new grant matches, turned on only when George says so. (#200, #329 merged, no QA PASS yet; #457; verification issue #459 closed without merge; George turns on sending)
- [x] **Done** F-506 Award history from USAspending: shows past federal awards for similar grants, like typical size and how much went to Utah.
- [x] **Done** F-507 Foundation grant history (ProPublica / 990-PF): looks up what a foundation has given in the past, noting the year and any gaps.
- [ ] **Awaiting QA** F-508 Response strategy builder (cited drafts): drafts a grant response where every number links to its source; staff must approve before export. (#353 squash-merged at da2c67c; status flip pending)
- [x] **Done** F-509 Grant match eval set and regression gate: a test set of grants that makes sure match quality stays good over time.

## Phase 6: Safety checks and launch

- [x] **Done** F-601 Nightly audit script: runs nightly and fails on serious problems. QA PASS #377.
- [ ] **Awaiting QA** F-602 Security review: a full check that data access rules, passwords and software are all safe. (#432 and #409 merged, #409 at ad26d53; #420 and #469 merged; merge delegated under D-058)
- [ ] **Not started** F-603 Legal review gate: a written legal opinion on health privacy rules and court records, with required agreements signed. (George only: legal opinion and BAAs)
- [ ] **In progress** F-604 Real-data onboarding runbook and migration: a step-by-step plan for loading FAS's real data, practiced first on fake data. (#453 merged at 31d5466, #445 at 3569647; George runs the go-live checklist in #442)
- [ ] **Not started** F-605 Board launch: board accounts created, board packet delivered and their feedback recorded. (George only: after F-403, F-603, F-604)

---

Standing rule: this checklist is updated by a small QA-reviewed docs PR after every merge.
