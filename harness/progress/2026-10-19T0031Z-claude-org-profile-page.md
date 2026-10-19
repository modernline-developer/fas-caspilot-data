## 2026-10-19 00:31 (UTC) — Claude Code (cloud, Engineer) — FAS profile page (Refs F-503): staff keep the eligibility facts in org.settings
George approved building this in chat on 2026-10-19 ("Yes" to starting the Org profile page so staff can update FAS's themes, years operating, audit status and SAM status without a code change). No feature id; it feeds F-503's eligibility checks.

Did:
- **Page** `/staff/grants/profile` ("FAS profile", a fourth tab in the Grants section, `lib/shell/sections.ts`). Admin and staff only (the `/staff` route guard; board viewers get the 403).
  - Fields: 501(c)(3) Yes/No/Not sure, SAM.gov Active/Expired/Not sure, audited financials Yes/No/Not sure, years operating, annual budget, program themes and who FAS serves (one per line), service counties from the geo_county Utah list with "Choose all 29 Utah counties" and "Clear".
  - Plain hints under every field. "Not sure" (or an empty box) stores nothing, so `profileFromOrgRow` reads 'unknown' and matching flags the fact instead of guessing. 0 years and "No" audit are stored as facts.
  - `components/grants/OrgProfileForm.tsx`; the form keeps typing on a refused save.
- **Validation** `lib/grants/profile-form.ts` (`parseProfileForm`, server side in `app/(app)/staff/grants/profile/actions.ts`): whole numbers only (years 0–200, budget to $1bn; "$250,000" accepted), lists trimmed and de-duplicated, at most 30 lines of 80 characters, the F-508c privacy guard on every line (phone, email, address, case number refused), counties must be in the Utah list.
- **Write** `org_settings_save(patch jsonb)` (migration `20261019003000_org_profile_settings.sql`, SECURITY DEFINER, `search_path = pg_catalog, pg_temp`): checks the caller is admin or staff, accepts only the 8 profile keys, merges into `settings` (unrelated keys stay; a null removes its key), scoped to `app_org_id()`, and writes one `audit_log` row (`org.settings.save`, key names only, no values) in the same transaction.
- **RLS decision:** `org_upd` stays admin-only (no policy change). Staff write settings only through `org_settings_save`, so a direct API call cannot skip the key whitelist or the audit row; value checks (types, lengths, privacy guard) run on the form path only, so a direct RPC call skips them (QA note 2, open) (QA note 1 on #372, George approved the fix 2026-10-19). Board viewers, other orgs, anon and no-role cannot save. The existing `tests/db/rls.test.ts` matrix passes unchanged.
- Matching: `MatchQuery.recompute` already calls `loadOrgProfile`, which reads `org.settings`, so the next recompute uses the saved facts. The save message says so.

Tests:
- Unit `lib/grants/profile-form.test.tsx` (14): parse, Not sure → null, 10 refusal cases, round trip through `profileFromOrgRow`, route access for the 3 roles, render.
- DB `tests/db/org-settings.test.ts` (10): who may save, own org only, merge keeps unrelated keys and null removes a key, audit row, unknown keys refused, a direct update by staff or a board viewer changes nothing (settings, UEI or name), admin still can, and the function is SECURITY DEFINER with a fixed search_path.
- E2E `tests/e2e/org-profile.spec.ts` (axe, 375 px no overflow, refusal, save, reload, reset); `layout-parity.spec.ts` gains the route.
- Screenshots: `docs/design/reviews/org-profile/after/` (375, 1024, 1440, staff). The shots `manifest.json` is left out to stay under the 400-line cap; `pnpm shots -- --id org-profile --tag after --role staff --route /staff/grants/profile` regenerates it.

State: lint, typecheck, unit, `pnpm gate` (393 lines), full `test:db`, and the e2e specs above green against local Supabase.
Left:
- PR #371 (FAS_MISSION_THEMES fallback when program_themes is missing) stays compatible: an empty themes box removes the key, so the fallback applies.
- George enters the real FAS facts in the app; nothing real is in seed or code.
- No history view of past saves yet (the audit rows exist; admins can read them).
Decisions: George's approval above (2026-10-19, in chat); no new D-number.
