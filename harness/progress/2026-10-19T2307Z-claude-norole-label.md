## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #101 No-role account menu label
Did: `roleLabel` in `lib/shell/nav.ts` returns "No role assigned" instead of "Unknown" for a user with no role. It now uses an own-key check (`Object.hasOwn`), so a role string like `constructor` also gets the label instead of an inherited `Object` method. Admin, Staff and Board · read-only are unchanged.
Tests: `lib/shell/nav.test.ts` › "account menu role label (#101)": five no-role strings (including `constructor`, `toString` and empty) read "No role assigned"; the three role labels are unchanged. It failed before the fix ("Unknown"). No e2e spec asserts "Unknown".
Left: none. Files touched are only the two #101 allows, plus this entry (D-041 replaces the old `harness/progress.md` append).
Decisions: none.
