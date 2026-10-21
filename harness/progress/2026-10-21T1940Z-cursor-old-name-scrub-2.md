# 2026-10-21T1940Z — second pass removing the old company name from config and docs

- Branch cursor/old-name-scrub-2. List from QA's PASS comment on #522.
- .cursor/environment.json and .cursor/environment.example.json name: "FAS Evidence".
- docs/PRD.md owner line and admin row, docs/source/deck-public-data-to-proof.md, docs/PRIVACY_AND_COMPLIANCE.md, grok/01_chief_of_staff_kickoff.md (lines 6 and 10), docs/design/design-system-v1.md:287, the two mockup render scripts' output path and .claude/agents/designer.md now say FAS Evidence, FAS, or that George Mogga built FAS Evidence and donated it to Family Advocacy Services.
- Matches open PR #490 line for line, except kickoff line 10, where #490 also changes the data-use clause; only the name sentence changes here.
- Kept: the n8n host and live sender (George confirmed 2026-10-21 13:33 MT), banned-word guard tests and brand rules, the applied migration comment and historical harness notes.
Evidence: Local checks (Node 22, D-060): lint, typecheck, vitest, `nightly-audit --secrets-only` and `pnpm gate` results are in the PR body.
