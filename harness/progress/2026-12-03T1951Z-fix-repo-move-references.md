# Repo move: alerts and the merge gate point at modernline-developer/fas-caspilot-data

- On 2026-12-03 the repo moved from aimogga/fas-caspilot-data to modernline-developer/fas-caspilot-data after the aimogga account was lost. Three places still named the old repo, so they would fail silently.
- `packages/ingest/ingest-alert.ts`: the default `INGEST_ALERT_GITHUB_REPO` is now the new repo, so the GitHub-issue fallback for failed ingests opens issues where people can see them. Tests updated.
- `n8n/ingest-failure-alert.json` (still `active: false`): the list, open and close nodes use owner `modernline-developer`. Its GitHub credential on n8n.casepilot.io was an aimogga token and has to be replaced by hand (George, D-014).
- `scripts/merge-gate-hook.mjs` (D-013 PreToolUse hook): `REPO` is the new repo; the aimogga names stay gated. It now also catches `gh pr merge` (by cwd or `-R/--repo`), which it missed before. `gh pr merge` with no number is blocked with a message asking for the number. Tests: 9 passed.
- Evidence: vitest, lint, typecheck, `pnpm gate`. Design docs that cite old `aimoggas-projects.vercel.app` preview hosts are history and were left alone.
- `.gitignore`: `.cursor/mcp.json`, `.mcp.json` and `.claude/settings.local.json` are ignored, since local MCP configs often hold tokens and the repo is public since 2026-12-03.
