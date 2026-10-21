# F-602: intake_rollback is service-role only (advisor lint 0029)

- Branch `claude/intake-rollback-service`, stacked on #409 (`claude/f602-security`); both edit the advisor allowlist and its audit test.
- Migration `20261020004000_f602_intake_rollback_service_only.sql` drops `intake_rollback(uuid)` and adds `intake_rollback(actor uuid, batch_id uuid)`. It is SECURITY DEFINER with `search_path = pg_catalog, pg_temp` and executable by service_role only. It reads role and org from `auth.users`; checks, error codes and audit row are unchanged, and the audit actor is the passed user id.
- `/api/intake/rollback` calls it through `createServiceClient()` with the signed-in user's id (`lib/intake/commit-http.ts`). Without a service role key it answers 500 and changes nothing.
- `harness/advisor-allowlist.json` no longer lists `intake_rollback`; the nightly audit test now treats the lint on it as a finding.
- Tests: `tests/db/intake-commit.test.ts` covers the actor-based rollback, refusal of direct browser RPCs for every role, privileges and prosecdef/proconfig; `lib/intake/commit.test.ts` covers the route wiring. `pnpm test:db` 1035/1035 locally.
- Supervisor: apply this migration on fas-dev together with the merge (after #409's). The app and the migration must go out together.
