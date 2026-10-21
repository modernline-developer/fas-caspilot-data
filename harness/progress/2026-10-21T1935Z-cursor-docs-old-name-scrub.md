# 2026-10-21T1935Z — docs no longer name the old company as the Supabase org owner

- Branch cursor/docs-old-name-scrub.
- AGENTS.md, docs/RUNBOOK_REAL_DATA.md, docs/ops/REAL_DATA_GO_LIVE_2026-10-20.md: the Supabase org is described as the org that hosts FAS Evidence instead of by the old company name. Meaning (Pro plan since 2026-10-20, D-054) unchanged.
- grok/roles/engineer_supervisor.md, docs/ARCHITECTURE.md and two AGENTS.md lines keep the n8n host as a literal infrastructure value (Supervisor decision); no prose there attributes the app to the old company.
Evidence: Local checks (Node 22, D-060): lint, typecheck, vitest, `nightly-audit --secrets-only` and `pnpm gate` results are in the PR body.
