# Decisions Log

Format per decision: context → options → recommendation → cost/risk → **George's decision + date**. The Chief of Staff writes memos; George decides.

## Open

*(none)*

## Decided
*(move items here with George's decision and date)*

### D-001 Account and repo ownership
Options: (A) CasePilot-owned GitHub org, Vercel team and Supabase org under casepilot.io identities; (B) existing personal or ModernLine accounts.
Recommendation: **A.** CasePilot's Google Cloud already runs under a casepilot.io account; keep the product's code, hosting and data under CasePilot too, so it's clean to transfer, audit or sell later.
Decision: **A**, per recommendation. Decided by George in chat. · Date: 2026-10-08
Note (2026-10-10): selling the data or a paid product is ruled out by D-015.

### D-002 Scheduler for data pulls and alerts
Options: (A) n8n at n8n.casepilot.io triggers ingest functions in the repo and sends alerts/digests; (B) Supabase scheduled jobs + Edge Functions only; (C) GitHub Actions cron.
Recommendation: **A**, with all transformation logic in `packages/ingest/` (tested in CI). n8n is already running on CasePilot's Google Cloud and is good at schedules and notifications. New workflows are created inactive; existing live workflows aren't edited without George.
Decision: **A**, per recommendation, including the inactive-by-default and no-edits-to-live-workflows rules. Decided by George in chat. · Date: 2026-10-08

### D-003 In-app LLM provider for strategy drafts
Options: xAI (Grok) API, Anthropic, OpenAI, or others, behind `lib/llm/`.
Criteria: reliable structured (JSON) output, data-retention terms, cost, and BAA availability if anything sensitive could ever reach it (the design sends aggregates only).
Recommendation: pick one provider for v1 after a 5-opportunity bake-off scored by QA on citation accuracy; keep the adapter so it can change.
Decision: per recommendation: run the 5-opportunity bake-off scored by QA on citation accuracy, pick the v1 provider from its result, and keep the `lib/llm/` adapter. Decided by George in chat. · Date: 2026-10-08
Amendment (F-508a, #222): Gemini is the v1 primary provider and OpenRouter free tier is the fallback, kept within its free limits by the free-tier guard in #227 (F-508a1: `:free` models only, 18/min and 45/day local caps, 429 cooldown, 402 off until the next UTC day; split from #222 to stay under D-012); the 5-opportunity QA bake-off (F-508 eval) now compares the two. Free tiers may use prompts for training, which is acceptable because only public data and suppressed aggregates are ever sent; switching Gemini to a paid tier is a config change. Decided by George in chat. · Date: 2026-10-15
Bake-off result (F-508i, #244): the live run on 2026-10-18 (`harness/audits/llm-bakeoff-2026-10-18.md`) makes Gemini the automatic leader on the decision rule: citation accuracy 100% (58/58), 5/5 drafts valid and DRAFT, against OpenRouter 89.5% (17/19), 2/5 valid, 0 DRAFT (3 timeouts). Gemini stays primary and OpenRouter free tier stays the fallback; nothing switches, so no George gate. The run used `nvidia/nemotron-3-super-120b-a12b:free` for OpenRouter because the default `google/gemma-4-31b-it:free` was rate-limited upstream (429) all morning; the app default is unchanged. Strategy drafts call the model with a 60 s limit (`STRATEGY_TIMEOUT_MS`, PR #351): Gemini 3.8 Flash took 25-59 s per draft. · Date: 2026-10-18

### D-004 PDF and Word export method
Options: (A) print-optimized HTML route rendered to PDF with headless Chromium + a DOCX library; (B) a React PDF library; (C) a paid document API.
Recommendation: **A**: one design source for screen and print; no third party sees the data.
Decision: **A**, per recommendation. Decided by George in chat. · Date: 2026-10-08

### D-006 Hosting plans and compliance tier
Questions: Supabase and Vercel plan levels, region, backups, and whether BAAs are available/needed before real provider data (see PRIVACY_AND_COMPLIANCE.md).
Recommendation: free/low tiers for Phases 0–5 (synthetic data); upgrade before Phase 6 based on the legal opinion.
Decision (2026-10-08): per recommendation: free/low tiers for Phases 0–5 (synthetic data); upgrade before Phase 6 based on the legal opinion. Decided by George in chat. · Date: 2026-10-08
Update (2026-10-12): the **plan levels only** are superseded: **Supabase Pro (up to $60/mo) and George's current paid Vercel plan**. Decided by George Mogga; relayed by George Chief of staff at 10:01 PM MT. · Date: 2026-10-12
Still in force from 2026-10-08: the upgrade before Phase 6 based on the legal opinion.

### D-007 Cursor and MCP configuration
Questions: which MCP servers local vs. cloud agents may use; credentials scope.
Recommendation: Cursor's `mcp.json` currently points at the ModernLine n8n MCP server; for this repo, use the CasePilot n8n instance (dev workflows only). Enable Supabase MCP for dev/preview projects only, Vercel MCP read-mostly, Context7 for current library docs, Playwright MCP for QA. No MCP gets production credentials. See PLUGIN_INVENTORY.md.
Decision: per recommendation. Decided by George in chat. · Date: 2026-10-08

### D-008 Multi-organization design
Recommendation: `org_id` on every FAS table and RLS by org from day one; no billing or self-service signup in v1.
Decision: per recommendation. Decided by George in chat. · Date: 2026-10-08

### D-010 Foundation opportunity inputs
Questions: how foundation opportunities get in (manual entry, CSV export from the foundation research tools FAS already uses, or both) and whether those tools' terms allow importing their data.
Recommendation: manual + CSV in v1; check each tool's export terms before automating.
Decision: per recommendation: manual + CSV in v1; check each tool's export terms before automating. Decided by George in chat. · Date: 2026-10-08

### D-011 Lint and test stack
Context: PR #1 tried Biome + `node --test` to keep the lockfile under the diff cap; AGENTS.md specifies ESLint + Vitest. PR #3 shipped ESLint + Vitest (`eslint.config.mjs`, `vitest.config.mts`) and PR #1 was closed as superseded.
Decision: **ESLint for lint, Vitest for tests**, matching AGENTS.md. Smoke check stays `pnpm lint && pnpm typecheck && pnpm test`. Adopted with George's merge of PR #3 (84e8f09). · Date: 2026-10-08

### D-012 Diff cap: what counts toward max_diff_lines
Context: F-003 (PR #3, setup-flow Cloud Agent environment) came in at 624 changed lines excluding `pnpm-lock.yaml` and the generated `supabase/config.toml`, over the 400-line `max_diff_lines` in the packet template. George approved a one-time setup exception on 2026-10-08 and merged PR #3 (84e8f09).
Options: (A) count every changed line; (B) exclude lockfiles (`pnpm-lock.yaml`) and tool-generated files (e.g. `supabase/config.toml` from `supabase init`), but list them by name in the PR body; (C) keep counting everything and grant one-off exceptions case by case.
Cost/risk: low. The risk is a large hand-edit hidden in a "generated" file; QA checks that excluded files match their generator.
Decision: **B.** Lockfiles and tool-generated files don't count toward `max_diff_lines`; every PR lists the excluded files by name in its body, and QA checks they match their generator. Decided by George in chat. · Date: 2026-10-08
Clarification: the 400-line cap counts hand-written lines **added plus deleted**. Lockfiles and tool-generated files stay excluded and are still listed by name. George's words, answering QA's question "Should deleted lines count toward D-012's 400-line PR cap?": "Count added and deleted lines toward the 400-line cap, as QA has been doing." Decided by George in chat with QA at 9:28 PM MT. · Date: 2026-10-08

### D-013 Who merges
Decision: George no longer reviews or merges PRs. The Engineer Supervisor squash-merges a PR and deletes its branch once QA posts PASS on every acceptance criterion, with evidence, at the PR's current head sha; if the head moves after the PASS, QA re-checks first. `human_gate` is `none` for ordinary code and docs packets. After each merge or QA verdict, the Engineer Supervisor sends Chief of staff the test results plus 2–3 next-step options with a recommendation, and doesn't start the next packet until George's pick is relayed (unless it's already on the approved PLAN). Confirmed by George 2026-10-08. · Date: 2026-10-08

### D-014 Production approvals
Decision: Once QA PASSes at the current head sha and the preview works, the team may merge, deploy to production, apply production DB migrations, and create, edit and activate n8n workflows on n8n.casepilot.io without asking George. Only money or plan decisions go to George, through Chief of staff. Still gated on George (`human_gate: george`): real FAS data (Phase 6 legal gate; synthetic only until then), outbound emails, and acceptance-criteria changes. Note: Vercel project fas-caspilot-data currently skips production builds via an Ignored Build Step, which must be removed when production deploys start. Confirmed by George 2026-10-08. · Date: 2026-10-08
Supersedes: earlier gate lists that kept production deploys, production migrations and n8n workflow changes on George.

### D-015 Data use: FAS-only, grants only
Context: earlier planning notes described FAS Evidence as a product CasePilot could later offer or sell to other nonprofits, and asked Deep Research to clear sources for a future paid product.
Decision: Public and FAS data in FAS Evidence is used only (1) for FAS to measure and validate the problem it solves, and (2) to provide or attach that data in FAS's grant applications for government grants and through GrantAdvance. No resale, no paid product, no other use. Docs and copy that implied commercial or paid reuse are corrected to match. Decided by George Mogga; relayed by George Chief of staff (agent message to the Engineer Supervisor) on 2026-10-10 at 8:47 PM MT. · Date: 2026-10-10

### D-016 GitHub admin standing permission
Decision: The team (Engineer Supervisor, QA bot, Engineer Bot, UX/UI Design Bot) may do any GitHub admin needed on aimogga/fas-caspilot-data without asking George. That includes deleting merged branches, auto-delete of head branches, Actions secrets, repo settings and workflows. Admin actions use the shared GH_SECRETS_TOKEN (never printed or committed). Still gated on George: money or plan changes, real FAS data, emails in George's name, and acceptance-criteria changes. The QA gate and the main ruleset are unchanged. This does not permit weakening, disabling or bypassing the main ruleset, its required checks (ci, secret-scan), CI, the secret scan, the nightly audit or the staleness check. Any change to those, whether a ruleset edit, an Actions setting or a workflow file, goes through a PR with QA PASS at the head sha before merge. Decided by George Mogga; relayed by George Chief of staff (agent message to the Engineer Supervisor) on 2026-10-10 at 9:11 PM MT. · Date: 2026-10-10

### D-005 Outcome questionnaires
Options: OQ-45 (adults) + Y-OQ (youth), which Utah's public mental health scorecards use (licensing cost to confirm); or PHQ-9 + GAD-7, which are free but have no Utah comparison.
Decision: **PHQ-9 and GAD-7 now.**
- Built as a pluggable instrument registry, so OQ-45 and Y-OQ can be added later without schema rework.
- Store total scores only (per Chief of staff's 10:02 PM MT 2026-10-12 relay of George's 10:01 PM decision).
- The need-score weights stay open and are not decided here.

Decided by George Mogga; relayed by George Chief of staff at 10:01 PM MT. · Date: 2026-10-12

### D-009 Cost caps
Decision (locked; decided by George Mogga, relayed by George Chief of staff at 10:01 PM MT):
- Cursor: $60 plan with $0 on-demand. (Dropped 2026-10-19, D-048: George no longer pays for Cursor.)
- Supabase Pro, up to $60/mo.
- Vercel: George's current paid plan.
- Nightly Audit: under $2 per run.
- In-app LLM: $25/mo, starting in the grants phase (Phase 5).

From George's 7:55 PM MT relay: no cap on parallel agents; when usage runs out, work pauses and resumes after the reset.
Implementation note (not George's words): the Nightly Audit runs on a GitHub Actions cron.
· Date: 2026-10-12

### D-017 County coverage (design)
Decision: **The board shows all 29 Utah counties, with FAS's service counties highlighted.** Decided by George Mogga; relayed by George Chief of staff. · Date: 2026-10-12

### D-018 Dashboard defaults (design, DS-07)
Decision: **The dashboard defaults are approved:** the latest complete quarter, M1 as the lead metric, and a 60-day never-started window. George's words: "Yes, use those dashboard defaults and that stale rule." Decided by George Mogga; relayed by George Chief of staff. · Date: 2026-10-12
Note: the prior-quarter comparison in DS-07 is a designer default that George has not approved.

### D-019 Manual foundation grants (design, DS-07)
Decision: **Manual foundation grants are shown** on the dashboard, tagged as manual entry (consistent with D-010). Decided by George Mogga; relayed by George Chief of staff. · Date: 2026-10-12

### D-020 County outlines (design, DS-06)
Decision: **The county outlines are approved** (Census county outlines). Decided by George Mogga; relayed by George Chief of staff. · Date: 2026-10-12

### D-021 Stale rule (design, DS-05)
Decision: **Data counts as stale once it is one update cycle overdue.** George's words: "Yes, use those dashboard defaults and that stale rule." (same approval as D-018) Decided by George Mogga; relayed by George Chief of staff at 9:58 PM MT. · Date: 2026-10-12

### D-022 Need-map bins placeholder (design, DS-06)
Decision: **Keep the 5 equal-count bins as a placeholder** until George sets the need-score weights. The need-score weights stay open and are not decided here. In-scope ruling by George Chief of staff (not a George decision). · Date: 2026-10-12

### D-023 Production uses fas-dev Supabase (ops)
Decision: **Production (fas-caspilot-data.vercel.app, Vercel production branch main) uses the synthetic fas-dev Supabase (zlizvzpatfyhdydfmxef), with no real FAS data, until a real prod project exists.** Decided by George Mogga; relayed by George Chief of staff at 10:15 AM MT. · Date: 2026-10-13

### D-024 GitHub-issue alerts as interim F-201 exception (ops)
Decision: **Until #122 (Cloudflare challenge on the n8n webhook) is resolved, a GitHub issue labeled `ingest-alert` counts as the F-201 failure alert, as a time-limited exception.** George's words: "Approve 1: GitHub-issue alerts count for F-201 as a time-limited exception" Decided by George Mogga; relayed by George Chief of staff at 11:03 AM MT. · Date: 2026-10-13

### D-025 Need-score weight storage (data)
Decision: **Need-score weights are stored as fractions and shown as points.** George's words: "Approve 2: store weights as fractions, show them as points" Decided by George Mogga; relayed by George Chief of staff at 11:03 AM MT. · Date: 2026-10-13

### D-026 Need-score weights v1 → v2 (data)
Decision: **Start at v1 = SAIPE poverty 50, SAHIE uninsured 50; then v2 = SAIPE poverty 30, SAIPE child poverty 20, SAHIE uninsured 30, ACS single-parent households 10, ACS no-vehicle households 10.** George's words: "Approve 3: start at poverty 50 and uninsured 50, then the later weights as listed" Decided by George Mogga; relayed by George Chief of staff at 11:03 AM MT. · Date: 2026-10-13
Note: this supersedes the "weights stay open" part of D-022; the bins placeholder itself is not changed here.

### D-027 Cloudflare fix done by George (ops, #122)
Decision: **George applies the Cloudflare fix himself; the team sends him the steps.** George's words: "Approve 4: send me the Cloudflare fix steps and I'll do it" Decided by George Mogga; relayed by George Chief of staff at 11:03 AM MT. · Date: 2026-10-13

### D-028 Harness gate script and hook (process)
Decision: **Deterministic PR rules run as code, not instructions.** `pnpm gate` (`scripts/pr-gate.mjs`) runs lint, typecheck, unit tests, the secret scan over tracked and untracked files, the D-012 count (added + deleted vs `origin/main`; lockfiles, markdown, binaries and the files in `harness/generated-files.json` are excluded and named), the 300-char line check on changed code files, and the progress check (since D-041: exactly one new `harness/progress/` entry file), and prints one `step | requirement | verdict | evidence` row per rule. `scripts/pr-gate-hook.mjs` with `.claude/settings.json` runs the gate before any `git push` from a Claude Code session and blocks the push when a row fails. Harness scripts and hooks: `scripts/nightly-audit.mjs` (nightly audit and the CI secret-scan), `scripts/audit-staleness.mjs`, `scripts/test-db.mjs`, `scripts/pr-gate.mjs`, `scripts/pr-gate-hook.mjs`, `.claude/settings.json`. From George's harness prompt (2026-10-13, layer 3); George approved the plan in chat. · Date: 2026-10-13

### D-029 Branch per packet, worktrees, no shared files (process)
Decision: **One branch and one PR per packet, built in its own git worktree from `origin/main`.** `git fetch && git merge origin/main` at the start of every step; never rebase or force-push; two packets never edit the same file in the same window. `harness/progress.md` and `docs/PROGRESS_CHECKLIST.md` are the only shared files: each packet appends its entry once, last, right before its PR opens; a merge conflict there is resolved append-only (both entries kept, the branch's own last). George approved one branch per packet on 2026-10-13 (supersedes the single-branch rule for harness runs). *Progress entries: superseded by D-041 (2026-10-16); each packet adds its own `harness/progress/` file, so progress.md is no longer shared.* · Date: 2026-10-13

### D-030 Test fixture secrets (process)
Decision: **Any secret-shaped fixture value in a test is the literal `not-a-secret`** (on the scanner's `PLACEHOLDERS` list). The scanner reads git-tracked files only, so a local scan must include untracked files; `pnpm gate` does. Lesson: #137 and #141 each lost a CI round to a made-up token. · Date: 2026-10-13

### D-031 QA gates to pre-check (process)
Decision: **Before a PR opens:** no changed code line over 300 chars; the PR body has `Refs F-xxx` (or `Closes #n`) and names every excluded generated file; the branch is 0 behind `main`. `pnpm gate` enforces the first and prints the others as manual rows. Source: QA verdicts on #137 and #141. · Date: 2026-10-13

### D-032 Merge train for stacked PRs (process)
Decision: **Stacked PRs merge with merge commits, in dependency order, each once `ci` and `secret-scan` pass on its head.** A train branch is its predecessor's branch plus its own change (the predecessor is merged in, never rebased); a stacked PR targets its parent until the parent merges, then GitHub retargets it to `main` and deletes the merged branch. Merge commits, not squash, for train PRs (D-013 squash stays for single PRs): squashing a parent rewrites its history and turns every child into a conflict (lesson: #141 → #151). `ci.yml` runs on every `pull_request` whatever its base, because the retarget to `main` fires no new run. D-012 for a train PR is measured against its parent branch until the parent merges; a reviewer's count against `main` includes the predecessors' work and is not a finding. ~~`harness/progress.md` merges with `merge=union`.~~ *Never applied (no `.gitattributes`; GitHub ignores custom merge drivers anyway); replaced by one file per entry, D-041.* Merge order and per-PR evidence live in the supervisor's `checks.md`. George: "actions is back on, start merging in stack order" (2026-10-14). · Date: 2026-10-14

### D-033 Board page reads through a server-only service-role client (privacy, #168)
Decision: **The board dashboard computes its suppressed aggregates server-side with the service-role key (`lib/supabase/service.ts`) and never with the viewer's session.** F-102 RLS gives `board_viewer` no access to FAS record tables, so a board page built on the viewer's client was empty. The service client exists only in server code (it throws in a browser), only `SUPABASE_SERVICE_ROLE_KEY` enables it, and the page still applies rule 4 suppression (n < 11, complementary) before anything reaches the browser. Raw rows never leave the server. Flagged to George as a privacy design decision; reverse by giving `board_viewer` SELECT policies on the F-304 metric views instead. · Date: 2026-10-14

### D-034 Lessons from the merge train (engineering)
Decision: **Three rules from the 39-PR train.** (1) API routes insert `audit_log` rows without RETURNING (`.insert(row)`, never `.insert(row).select()`): the table's SELECT policy is admin-only, so a staff insert with RETURNING is rejected by RLS and the route reports a failed audit entry after the record saved. (2) Client forms that tests drive expose `data-hydrated` (`lib/use-hydrated.ts`, a `useSyncExternalStore` hook) and the e2e waits for it before typing: controlled inputs drop anything set before React hydrates, and native submits fire before the handler exists. (3) `[data-slot=table-scroll]` is `position: relative` and becomes a focusable named region when it overflows: Tailwind's `sr-only` is `position: absolute`, so unpositioned scrollers let hidden cell text widen the page at 375 px, and axe requires keyboard access to a real scroller. e2e files that walk many routes or run axe set their own `test.setTimeout`; assertions on shared-database state (freshness rows, pipeline counts) match loosely because specs run in any order. · Date: 2026-10-14

### D-035 Chart kit rules (engineering, #185–#196)
Decision: **Four rules from the visual-first run.** (1) A chart's HTML is `role="img"` with the summary sentence as its label, so its children are presentational: anything interactive (the keyboard-walkable hover layer) is a sibling positioned over the plot, never a descendant, and the words it shows also live in the chart's table view for keyboards. (2) A hidden value is `null` all the way through and draws as a hatched band with the words `Hidden (n < 11)`; a chart never draws a zero for a suppressed cell and never prints `n = <number>` in exported text. (3) Standalone SVG for Office (the DOCX pictures) must be well-formed XML: one attribute per name on every tag (LibreOffice and Word drop the whole picture, and its fallback, on a repeated attribute, with no error); a unit test checks it. (4) Value labels at a plot edge move inward whatever the slope, and every `fmt` unit is a suffix unless it starts with `$`. · Date: 2026-10-15

### D-036 End-to-end assertions follow the CI seed (process, #191, #192)
Decision: **An e2e test asserts what the code guarantees for the CI seed, not the shape of the richest fixture.** The seed carries four quarters for some metrics only, so a trend section may show one to three charts; a test that pins a count the seed cannot produce is the test's bug. Hover tests move the pointer to the last pixel inside a layer, never to its edge. The gallery route (`/ui`) is the place for behaviour that needs a known fixture, and a throwaway fixture route (deleted before the PR, guard entry restored) is the way to look at a component with made-up data before CI runs. · Date: 2026-10-15

### D-037 Single-branch packets under the supervisor (process)
Decision: **With QA and design gates off (George, 2026-10-14), the Engineer Supervisor squash-merges its own PR once `ci` is green on the head; one branch per packet off `origin/main`; after every merge, `origin/main` is merged into each open branch and that branch's `harness/progress.md` entry is moved last before the push (`pnpm gate` enforces the order).** *The progress.md step is superseded by D-041 (2026-10-16): entries are separate files, so a main merge no longer touches them.* GitHub refuses the squash on a progress.md conflict even when git merges it cleanly, so the main merge happens before the squash, not after a refusal. CI runs about eight minutes; a push cancels the running one, so fixes are batched. · Date: 2026-10-15

### D-038 Utah Courts filings workbook: reuse confirmed (data terms, F-207)
Decision: **The Utah Administrative Office of the Courts confirmed in writing that there are no restrictions on the public "Yearly Filing Counts 2010-2026.xlsx" file.** Krystle Smith (CasePilot) asked courtdatarequest@utcourts.gov on 2026-10-12, naming FAS, the two uses (measuring need by county; citing or attaching figures in grant applications) and that the data would not be sold or resold and the Courts credited; the AOC replied on 2026-10-15: "There are no restrictions on this public data file." `source_registry.ut_courts` now carries `commercial_ok = true` and the confirmation in `license` (migration `20261015190000_f207_ut_courts_terms.sql`); `docs/DATA_SOURCES.md` row updated. The email stays in George's inbox as the record; it is not copied into the repo. · Date: 2026-10-15


### D-039 n8n workflows reference credentials and the production URL, not `$env` (ops, n8n)
Decision: **The exported workflows in `n8n/` call `https://fas-caspilot-data.vercel.app/...` directly and authenticate through n8n credentials, never `$env`.** n8n.casepilot.io is n8n Cloud, which exposes no `$env`; the earlier `={{$env.FAS_*_URL}}` and `Bearer {{$env.INGEST_TOKEN}}` form could never run there. The ingest token lives in the Header Auth credential "FAS ingest token" (`hJd3gjSOX9o2ITvB`, header `Authorization`, value `Bearer <INGEST_TOKEN>`); the digest mail goes through the SMTP credential "FAS digest mail" (`Cm0vSkudxS23Diz1`) from and to george@casepilot.io (George, 2026-10-15). Credential ids and addresses are not secrets; the token and the mailbox password live only in n8n. Every workflow is imported inactive; George activates them. Unit tests assert the production path, the credential reference and the absence of `$env`. · Date: 2026-10-15

### D-040 Design polish: the bar, the hover rule and the designer agent (design, DS-09 onward)
Decision: **Every page is polished to one written bar by one repo-defined agent, one sub-packet per PR.** George (2026-10-15) set the order (Home → County need map → Grant matches → Board summary + print → Login + 403, then the rest; dark mode last), the hover rule (every number, chart point, map county, badge and status chip shows what it means in plain words, the source, the as-of date and why a value is hidden; pointer hover, keyboard focus and tap show the same text, and the words also live in a footer or table), the evidence (before/after shots at 375/1024/1440 in every PR plus one living review page) and the gate (merge on green CI, review afterwards). The bar is `.claude/skills/design-polish/references/polish-bar.md` (hierarchy, restraint, plain language, hover layer, visible guardrails, WCAG 2.2 AA, responsive + print, evidence); the agent is `.claude/agents/designer.md`; the packet list is `docs/design/POLISH_PLAN.md`. Kit-only files (`app/globals.css`, `components/trust/index.tsx`, `components/trust/explain.tsx`, `harness/generated-files.json`) are never edited by a page packet; domain terms live beside their domain. Shots are committed under `docs/design/reviews/<id>/` (binaries are exempt from the 300-char check), at most 12 per PR; the sign-in password comes from `DESIGN_SHOTS_PASSWORD` and is never committed. · Date: 2026-10-15

### D-041 One file per progress entry (process, supersedes the progress.md parts of D-029, D-032, D-037)
Decision: **Each PR adds exactly one new file `harness/progress/<YYYY-MM-DDTHHMMZ>-<branch>.md` and edits no other entry; `harness/progress.md` is frozen history.** Every PR appended to the end of one shared file, so each merge to `main` made every other open PR conflict there; GitHub runs no `pull_request` workflow while a PR conflicts, so CI went silent, and each fix was a new merge commit that moved the head and restarted QA (D-013). On 2026-10-16 #234 needed seven such merges in about four hours, all on progress.md. The D-032 `merge=union` line never had a `.gitattributes`, and GitHub's mergeability check and merge button ignore custom merge drivers, so it could only have helped local merges. Separate paths never conflict. Name: UTC time from `date -u +%Y-%m-%dT%H%MZ`, then the branch with `/` turned into `-` (e.g. `2026-10-16T0358Z-claude-exciting-ritchie-7wg8ec.md`); filenames sort by time, so readers take `ls harness/progress | tail -3`, topping up from the end of progress.md while fewer than 3 exist. No index file (it would be shared again). Body, same as before: a `## YYYY-MM-DD HH:MM (UTC) — <agent> — <packet / feature>` heading, then `Did:`, `State:`, `Evidence:`, `Left:`, `Decisions:` lines. `pnpm gate` (`progressEntry()` in `scripts/pr-gate.mjs`, from `git diff --name-status base...HEAD`) fails an edit to progress.md, a changed or deleted entry, a badly named file or more than one new entry, and warns when there is none yet; the nightly audit reads progress.md plus every entry file. A branch opened before this decision moves its progress.md entry into a file. Agreed with the Engineer Supervisor. · Date: 2026-10-16

### D-042 Need-score weights v3: add mental health (data, F-210; supersedes the D-026 v1/v2 weights)
Decision: **The county need score includes mental-health need. v3 = SAHIE uninsured 25, CDC PLACES poor mental health (frequent mental distress) 25, HRSA mental health provider shortage (HPSA score) 20, Utah Courts family/juvenile filings per 1,000 residents 20, SAIPE child poverty 10.** George's choice: "Add mental health (Recommended)" for "New v3 config: uninsured 25, poor mental health (CDC PLACES) 25, mental health provider shortage (HRSA) 20, family/juvenile court filings per 1,000 20, child poverty 10." Decided by George Mogga in an engineering session on 2026-10-18. Stored per D-025 as fractions of 1 in `need_score_config` version `v3-mental-health-draft` (`uninsured_rate` 0.25, `mental_distress_rate` 0.25, `mh_hpsa_score_max` 0.2, `court_filings_juvenile_per_1000` 0.2, `child_poverty_rate` 0.1; params as v1.1: `z_cap` 3, `cv_flag_pct` 30), migration `20261018065600_f210_need_score_v3_mental_health_draft_config.sql`. The row is inserted **unapproved (`approved_by` NULL)**: it stays a draft until George approves it in the app, and the map keeps the current approved version until then. Court filings per 1,000 = juvenile court filings ÷ ACS total population × 1000, newest vintage of each, computed in `lib/need-score/derived.ts` with both source rows stored in the component. Juvenile court only: justice court is mostly traffic, and the ingest cannot yet split district filings by case type. **No-HPSA counties:** George, for a county with no designated mental-health HPSA: "Count as 0 (Recommended)" (no designated shortage area means less shortage, so the county still gets a need score from its other inputs and every Utah county stays on the map). The 0 is applied at compute time (`ZERO_WHEN_NONE` in `lib/need-score/derived.ts`) only when the HRSA ingest stored `mh_hpsa_score_max` as not published **and** the same run's `mh_hpsa_designated` row is 0 for that county and vintage; the component traces to that flag row (source_id, vintage, ingest_run_id). With no HRSA rows for the county at all, there is still no score. Supersedes the v1/v2 weights of D-026 (those rows stay as history and are never edited). · Date: 2026-10-18

*Approved: George Mogga approved need score v3 (D-042) on 2026-10-19 at 1:11 PM MT (19:11 UTC), relayed by Chief. Per the text above, v3 takes effect only once the `need_score_config` row `v3-mental-health-draft` is approved in the app (`approved_by` set); that in-app step is not done by this PR, and the map keeps the current approved version until it is. The D-003 change to Gemini only, approved at the same time, is recorded by #361 (its D-003 amendment), not here. Earlier text is unchanged.*

*Applied: `approved_by` set to `0ad833bf-5423-44f1-978b-145aa7bc1d80` on `need_score_config` row `v3-mental-health-draft` (fas-dev) at 1:24 PM MT on 2026-10-19 (19:24 UTC), per George's approval (1:11 PM MT via Chief, confirmed in chat at 1:23 PM MT); QA pre-check PASS. Recompute (`POST /api/ingest/need-score`) returned HTTP 200 `{"ok":true,"version":"v3-mental-health-draft","scored":23}`; `need_score` now has 23 rows (23 counties) for v3, and v3 is the newest approved version, so the need map uses it. Counties without every v3 input are left unscored by design.*

### D-043 FAS serves all of Utah (product, F-211)
Decision: **The FAS service area is all 29 Utah counties, with no special population focus.** George, 2026-10-18: "we want to serve all of utah". This replaces the DS-06a2 placeholder (5 synthetic fips "until FAS provides the real list"): migration `20261018060000_f211_service_area_all_utah.sql` puts every Utah `geo_county` row in `fas_service_county` (forward-only, idempotent; table and RLS unchanged) and the seed no longer inserts its own list. Copy that would list the service counties says "all 29 Utah counties (statewide)" instead of 29 names (board packet sentence and figure); packets read the service area from `fas_service_county`, not from the counties that happen to have cases. The grants test fixture `FAS_PROFILE_SYNTHETIC` is renamed in its `name` to "Synthetic test org" (no FAS facts are claimed) and serves all 29 counties. The need map keeps its FAS badge, outline and `?fas=1` switch for now; with every county served they mark all 29 (follow-up for a design packet). D-042 is reserved for the need-score PR in flight. · Date: 2026-10-18

### D-044 FAS mission themes include counseling, behavioral health, trauma and child welfare (grants, F-504)
Decision: **FAS's mission themes are `FAS_MISSION_THEMES` in `lib/grants/profile.ts`: therapy, counseling, mental health, behavioral health, family preservation, court-involved families, trauma, child welfare, social services.** George, 2026-10-18, answering the proposal to add counseling, behavioral health, trauma and child welfare: "yes add the counseling themes". FAS pays for mental-health therapy and counseling for families who can't afford it, many court-referred, in all 29 Utah counties. Fallback: `profileFromOrgRow` uses `FAS_MISSION_THEMES` when `org.settings.program_themes` is missing or not a list of strings; a stored list always wins, so FAS can change its themes without code. The synthetic fixture uses the same list. Without the fallback the real org row (no settings) gave themes `unknown` and mission fit could not score; QA found "Physical therapy and family counseling." scored mission fit 0. `hasTheme` drops unrelated senses before matching (word lists only): medical "therapy" (the #366 list, unchanged), "counseling" after legal, financial, credit, debt, career, academic, college, admissions or genetic, and "trauma" in trauma center/surgery/surgeon/surgical/unit/hospital and traumatic brain injury. Amendment 2026-10-19 (George, answering QA's questions on #371): employment, nutrition and tobacco-cessation counseling are not FAS matches — "No to number 1" — and foster care and kinship care are themes — "yes to number 2". George also wants housing counseling to count ("If we can provide housing counseling support then we want to"). The counseling exclusion now allows one word between the qualifier and "counseling" ("legal aid counseling", "debt management counseling"), and "trauma" also skips trauma care systems and registries. · Date: 2026-10-18

### D-045 Real FAS data starts as aggregate totals in a new production project (ops/privacy, F-604; supersedes D-023 once production points at it)
Decision: **FAS's first real data is aggregate totals only, entered on the `/staff/entry` aggregate form (F-303), in a new production Supabase project `fas-prod` (ref `jhgkqedyflfranngnodr`, org Casepilot, us-west-1), separate from the synthetic `fas-dev`.** George, 2026-10-19, answering "What FAS data do you want to load first?": "Totals only (Recommended)" (counts per county per period, no individual client records; the aggregate form takes quarters), and to "Can I set up a separate production database and hosting for it?": "Yes, totals-level setup (Recommended)" (Pro plan, about $25/month; fas-dev keeps synthetic data). The project was created on 2026-10-19 on the org's Free plan (no cost prompt); George upgrades the org to Pro before any real data, because Free projects pause after a week idle and have no daily backups. The empty schema (all 46 migrations, no seed) was applied before any real data existed: migrations 1–14 by an engineering session with George's approval, 15–46 by George in the fas-prod SQL editor as one transaction (the connector would not apply them from the session); a schema fingerprint (columns, constraints, indexes, RLS, policies, views, functions, triggers, grants, reference rows) matched a migrations-only local build exactly; after the real load no agent queries fas-prod and the Supabase connector's access to it should be removed or set read-only (runbook section 7). Client-level rows (case, application, authorization, delivery, outcome uploads) stay behind every gate in runbook section 1 (legal opinion, BAAs, HIPAA-ready plans); totals are four quarterly metrics per county (families served, episodes completed, applications approved, dollars paid) and are suppressed under 11 like every shared count. D-023 stays in force until the Vercel production variables point at fas-prod. · Date: 2026-10-19

### D-046 Nightly audit: F-601 ships in two PRs; the report goes on an issue, not a PR (ops, F-601)
Decision: **F-601 is delivered in two PRs, and the nightly report is posted as a comment on one open `audit-report` issue instead of a nightly PR.** George, 2026-10-19, after QA FAIL on #377 at 24d8bbc (check 7 dollar caps and the check 4 Supabase advisors not built; both need keys George adds and do not fit the D-012 cap): "Split into 2 PRs (Recommended)". #377 (part 1) merges with issue-per-finding, check 6 commands, runtime, the `llm_quota` request count and the #364 packet fix. **F-601b** (part 2) adds check 7 against the D-009 dollar caps (OpenRouter dollar spend, Cursor Cloud Agent usage, Supabase plan usage) and the check 4 Supabase advisors for fas-dev only: each reads the real API when its key is set (`OPENROUTER_API_KEY`, `CURSOR_ADMIN_API_KEY`, `SUPABASE_ACCESS_TOKEN`) and prints SKIPPED naming the key when it is not. F-601's acceptance criteria are unchanged; QA judges #377 on what part 1 covers, and F-601 is marked passing only after F-601b passes QA. To "the report goes on one standing issue instead of a nightly PR": "Issue comment is fine (Recommended)", because a nightly bot PR cannot pass `pnpm gate` (D-041) or QA before merge (D-013) and `harness/audits/*` is gitignored. Each night the dated report is a comment on the open `audit-report` issue, kept also as a 90-day artifact and the job summary; findings still get one `audit` issue each. `harness/NIGHTLY_AUDIT.md` Output and `grok/roles/nightly_audit.md` say so. · Date: 2026-10-19

### D-047 Ingest failure alerts go to George by email, not Slack (ops, F-201)
Decision: **The n8n ingest-failure-alert workflow emails George instead of posting to Slack.** George, 2026-10-19: "i want it to alert me on email not slack". F-201 AC2 already allows "n8n email or Slack", so acceptance criteria are unchanged. The Slack nodes from #376/#379 are replaced by n8n's Send Email node (SMTP credential `FAS alert SMTP`, recipient `$env.ALERT_EMAIL_TO`, sender `$env.ALERT_EMAIL_FROM`, plain text, 3 tries 5 s apart), with the same failure marking: an email that fails every retry edits the GitHub issue to `Delivered-by: email-failed` and labels it `email-failed`, which the nightly audit flags. No address is committed; George sets both env vars and the SMTP credential (for Gmail: smtp.gmail.com, port 465, SSL, an app password) on n8n.casepilot.io. This is the outbound email George's gate (D-014) covers; it goes only to the address he sets. Amendment 2026-10-19 (George: "i already have SMTP creditionals for inside of n9n"): the alert reuses the existing n8n SMTP credential `FAS digest mail` (id `Cm0vSkudxS23Diz1`, the one `n8n/grants-digest-weekly.json` sends with) instead of a new `FAS alert SMTP`, so importing the workflow links it with nothing to create. · Date: 2026-10-19

### D-048 No Cursor plan, so the nightly audit drops the Cursor $60 cap (ops, F-601)
Decision: **The nightly audit no longer checks Cursor spend.** George, 2026-10-19: "remove the cursor cap - im not paying that". He removed the `CURSOR_ADMIN_API_KEY` repository secret and added `OPENROUTER_API_KEY`. Check 7 (dollar caps) now reads only OpenRouter spend vs $25/mo, with Supabase plan usage still SKIPPED (no public endpoint); the Cursor reader, its secret in the workflow and its tests are removed. Issue #387 (Cursor HTTP 401) was closed by hand, because a skipped reader can never clear its own finding. The D-009 Cursor line is marked dropped; the other D-009 caps are unchanged. · Date: 2026-10-19

### D-049 D-012 line cap exemptions (process, amends D-012)
Decision: **Generated files, lockfiles, SQL fixtures and test snapshots do not count toward the 400 hand-written lines of D-012.** They are still listed by name in the PR body. Approved by George Mogga at 2:39 PM MT on 2026-10-19, relayed by Chief (FAS split plan). · Date: 2026-10-19

### D-050 Stacked PRs, at most 3 deep (process)
Decision: **Work too large for one PR may ship as a stack of at most 3 PRs.** Each part needs a QA PASS at its own head (D-013) and the parts merge strictly in order. After the part below merges, the next part is retargeted to `main` and updated by merging `main` in; no force-push and no rebase. Approved by George Mogga at 2:39 PM MT on 2026-10-19, relayed by Chief. · Date: 2026-10-19

### D-051 Claude Code is the Engineer; Cursor Cloud Agents are retired as the default (process/tools)
Decision: **Claude Code cloud sessions (`claude/*` branches) build all features and do the long coding. Copilot takes small issues labeled `Route: Copilot` (about 150 lines or fewer). Cursor Cloud Agents are no longer the default engineer and are used only for tiny, cheap jobs.** Queued work is tracked in issues labeled `Route: Claude` with a queue position. Approved by George Mogga at 2:39 PM MT on 2026-10-19, relayed by Chief. · Date: 2026-10-19

### D-052 D-041 clarified: exactly one new progress file per PR (process, clarifies D-041)
Decision: **Every PR adds exactly one new file under `harness/progress/`, never zero and never more than one, and edits no other entry; `harness/progress.md` stays frozen.** D-041 is otherwise unchanged. Approved by George Mogga at 2:39 PM MT on 2026-10-19, relayed by Chief. · Date: 2026-10-19

### D-053 Engineer → QA → merge handoff protocol (process)
Decision: **Handoff uses fixed PR comments.** (1) Claude marks the PR ready (not draft), 0 commits behind `main`, CI green, and comments `READY FOR QA @ <sha>`, plus `NEEDS DESIGN` when it changes UI. (2) The Engineer Supervisor pings QA (and Design when asked). (3) QA posts `QA VERDICT PASS @ <sha>` or `QA VERDICT FAIL @ <sha>`; on FAIL, Claude fixes on the same branch and comments READY again. (4) On PASS the Engineer Supervisor squash-merges and comments `MERGED @ <sha>, next: #N`. Approved by George Mogga at 2:39 PM MT on 2026-10-19, relayed by Chief. · Date: 2026-10-19
