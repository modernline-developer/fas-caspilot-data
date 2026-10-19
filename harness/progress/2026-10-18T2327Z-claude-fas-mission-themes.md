## 2026-10-18 23:27 (UTC) — Claude Code (cloud, Engineer) — F-504: FAS mission themes (counseling, behavioral health, trauma, child welfare)
Did:
- `lib/grants/profile.ts`: new `FAS_MISSION_THEMES` (therapy, counseling, mental health, behavioral health, family preservation, court-involved families, trauma, child welfare, social services). `profileFromOrgRow` falls back to it when `settings.program_themes` is missing or not a string list; stored themes still win. `FAS_PROFILE_SYNTHETIC.program_themes` uses the same list (only that line changed).
- `lib/grants/eligibility.ts`: `hasTheme` now reads a per-theme exclusion map. Therapy keeps the #366 medical list. Counseling drops legal, financial, credit, debt, career, academic, college, admissions and genetic counseling. Trauma drops trauma center/surgery/surgeon/surgical/unit/hospital and traumatic brain injury.
- Tests: fallback and stored-wins cases in `eligibility.test.ts`. In `score.test.ts`: "Physical therapy and family counseling." gets mission fit 10 via counseling; the excluded phrases score 0; "behavioral health" and "child welfare" match. Existing reasons now say "of 9 configured themes".
- D-044 recorded in `harness/DECISIONS.md` (George, 2026-10-18: "yes add the counseling themes").

State: lint, typecheck, unit tests green (1147). Stacked on `claude/grant-eligibility-fixes` (#366); gateBase set to that branch.
Evidence: `pnpm eval:grants` is the same on the parent and here (precision 87.5%, recall 93.3%, F1 90.3%, eligibility 100%, tp=14 fp=2 fn=1 tn=19). Five labels gain mission-fit points, and none crosses the threshold of 60. `tests/golden/match-eval.json` and `tests/golden/match-scores.json` are unchanged (`--write-golden` produced no diff).
Left:
- Retarget the PR to `main` after #366 merges.
- "housing counseling" (HUD) is not excluded yet. Add it if QA sees false hits.
Decisions: D-044.

Follow-up 2026-10-19 (QA PASS at 3039395, then George's answers):
- George: employment, nutrition and tobacco-cessation counseling are not matches ("No to number 1"); add foster care and kinship care ("yes to number 2"); housing counseling should count. D-044 amended with his words.
- `FAS_MISSION_THEMES` gains 'foster care' and 'kinship care' (11 themes). The counseling exclusion adds employment, nutrition(al), tobacco and smoking, and allows one word before "counseling" (closes QA's "legal aid counseling" / "debt management counseling" leak). The trauma exclusion adds care systems, registries and "trauma systems" (QA's EMS leak).
- Tests in `lib/grants/score.test.ts`; `pnpm eval:grants` unchanged (precision 87.5%, recall 93.3%). One unrelated unit test failed once in a full run while other jobs shared the machine and passed on three reruns; not touched.

Update 2026-10-19: #366 merged, so this PR now targets main; merged main after #366 and #368. Kept the D-044 themes and exclusions; took #368's fixture rename ("Synthetic test org", all 29 counties) and its D-043 test; D-043 sits before D-044 in DECISIONS.md. `pnpm eval:grants` still 87.5% precision / 93.3% recall.
