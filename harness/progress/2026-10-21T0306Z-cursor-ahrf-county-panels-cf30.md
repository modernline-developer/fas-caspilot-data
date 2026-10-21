# cursor/ahrf-county-panels-cf30: AHRF county panel (#478)

- Need-map county panel, five sections in order (mental health access, workforce and clinics per 10,000, family needs, context, staff detail). Each section ends with the shared `HrsaCitation` (`sourcesFor` in `lib/trust/hrsa-citation.ts`). No HRSA logo.
- Public and `board_viewer` get rates, percents, HPSA flags, and context (rural-urban code and population). Staff and admin also get raw counts, the v2 mismatch flag, and the high-need/no-HPSA flag. `NeedMapQuery.load` trims that before the client payload. `/need-map` stays signed-in; a signed-out request is the login page.
- Suppression stays local. F-306 `suppressCount` hides 0, and this view shows 0. Counts 1–10 and rates or percents taken from them render `<11`. Missing is "Not published". CMHC is staff-only, with the exact Medicare-certified note, and 0 is not "no CMHCs".
- Per-10k uses `popn_est_24`. Mismatch compares only `pers_povty_0_17_pct_23` to `child_poverty_rate` and `pers_noins_lt19_pct_22` to `uninsured_rate`, same source year, one decimal. Families 5–17 has no stored SAIPE series. Need-score weights are unchanged. HPSA codes are 0 none, 1 whole, 2 part.
- No new migration. Synthetic Salt Lake rows are in `supabase/seed.sql`. Not applied to fas-dev or fas-prod. No raw AHRF file.
