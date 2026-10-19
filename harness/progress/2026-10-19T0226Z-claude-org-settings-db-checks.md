## 2026-10-19 02:26 (UTC) — Claude Code (cloud, Engineer) — Org profile: value checks inside org_settings_save (Refs F-503)
Follow-up to PR #372 (stacked on `claude/org-profile-page`, gateBase set). QA notes 1 and 2 on #372 found that a direct RPC call to `org_settings_save` skipped the form's type, length and privacy checks (QA stored `"call 801-555-0100"` in program_themes). George asked for the best-practice call; the decision was a separate small PR so #372 could merge on its clean QA pass.

Did:
- Migration `20261019023000_org_settings_value_checks.sql` (forward-only):
  - New `org_settings_patch_problem(patch)` (STABLE, SECURITY INVOKER, fixed search_path, no grants) returns the first refused key or NULL.
  - Per key: booleans for 501(c)(3) and audit; `sam_status` active or expired; whole numbers 0–200 years and 0–$1bn budget; lists of at most 30 strings of 1–80 characters, not blank (Unicode spaces included), with no SSN (or the word "ssn"), email or phone shape, as `lib/knowledge/guard.ts` refuses them; word edges are spelled `[^0-9A-Za-z_]` like JS `\b`, since Postgres `\m` treats "é" as a word character; service counties at most 29 and each in geo_county Utah. A JSON null still removes its key.
  - `org_settings_save` replaced (CREATE OR REPLACE keeps its grants) to call it and raise 22023 "invalid value for <key>". The value is never echoed.
- The form (`lib/grants/profile-form.ts`) stays the full check and the friendly messages; this is the database backstop, like the org_knowledge CHECKs (F-508b). The DB rules are a subset of the form's, so nothing the form accepts is refused.
- Avoided `CASE … END` inside the plpgsql body: the Supabase CLI statement splitter failed on it ("syntax error at end of input"); limits are looked up from a small jsonb literal instead.

Tests: `tests/db/org-settings.test.ts` +24 cases (23 refused values, including the 5 from QA's notes on #373 at 059a911 each naming only the key and changing nothing; every form-producible value accepted; the helper is not executable by anon or authenticated).
State: see the PR body for the check results.
Left: street address, date of birth and case number shapes are form-only (their regexes need lookarounds Postgres lacks); add if a direct-RPC path ever ships.
Decisions: none new.

Update 2026-10-19 (QA FAIL at 7723b54): Postgres `\s` follows the database locale and also matched U+001C–U+001F and U+0085, which the form keeps, so four contrived form-accepted lines were refused. The blank and phone checks now use JS `\s` spelled out once as `sp` in the helper; U+FEFF (in JS `\s`) is now blank too. Tests: the accept case carries `\u001c` and `801\u0085555\u00850100`, and a lone `\ufeff` is refused.
