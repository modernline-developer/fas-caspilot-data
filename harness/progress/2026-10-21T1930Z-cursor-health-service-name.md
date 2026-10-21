# 2026-10-21T1930Z — health service name is fas-evidence

- Branch cursor/health-service-name.
- lib/health.ts: `GET /api/health` reports `service: "fas-evidence"` (type, value and the response check). lib/health.test.ts updated.
- package.json name and supabase/config.toml local `project_id` are `fas-evidence`.
- Overlap: PR #490 makes the same four changes with identical values, so whichever merges first leaves the other a no-op on these lines.
- Left with the old company name on purpose: the live sender address and the n8n webhook host (external, no obvious replacement), the applied migration comment, banned-word guard tests, docs covered by #490, and historical harness notes.
Evidence: Local checks (Node 22, D-060): lint, typecheck, vitest, `nightly-audit --secrets-only` and `pnpm gate` results are in the PR body.
