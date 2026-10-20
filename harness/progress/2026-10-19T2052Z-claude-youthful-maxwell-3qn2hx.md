## 2026-10-19 20:52 (UTC) — Claude Code (cloud, Engineer) — Supabase CLI access documented
Did: George added `SUPABASE_ACCESS_TOKEN` to the Claude Code cloud environment. Verified it (Management API 200 for fas-dev `zlizvzpatfyhdydfmxef`; `npx -y supabase@2.120.0 projects list` works). Added "Supabase CLI against fas-dev" to `AGENTS.md`: fas-dev only, always pass the ref, read freely, `db push` only after QA PASS, never `db reset --linked`, never print the token. The token is account-wide and also reaches `fas-prod` and `dhlvtisumrvhnqbeidlt`, so both are named as off limits. Replaced the stale "no FAS production database yet" line with the `fas-prod` ref (D-045). One line in `.github/copilot-instructions.md`: Copilot does not use the token.
State: docs only.
Evidence: PR checks (ci, secret-scan).
Left: QA PASS and merge.
Update: George added the token to Cursor's Secrets tab; `AGENTS.md` now says so. QA fix: fas-dev is "the FAS dev project", no longer "the only FAS Supabase project".
