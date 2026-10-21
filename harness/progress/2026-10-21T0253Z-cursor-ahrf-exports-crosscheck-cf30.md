# cursor/ahrf-exports-crosscheck-cf30: AHRF exports and v2 cross-check (#479)

- Shared CSV and grant/board packets that include AHRF carry derived metrics only (per-10k rates, percentages, HPSA flags, rural-urban code) plus the existing HRSA citation, original sources, and “Not endorsed by HRSA/HHS.” Counts of 1–10 and rates taken from them show `<11`. A count of 0 stays 0. Missing values show “Not published”. The raw file and dental fields are dropped.
- Staff CSV adds suppressed raw counts. A zero CMHC count is 0, with the note “AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.”
- `GET /api/staff/ahrf-v2` compares AHRF child-poverty and child-uninsured percents with the stored SAIPE/SAHIE inputs. An exact match and a same-tenth rounding difference are not flagged. A different vintage year is not flagged. A larger gap in the same year is flagged. Admin and staff receive it. Signed-out callers get 401 and board viewers get 403, before any rows are returned. v2 weights in the migration and the golden fixture are unchanged.
- No migration. fas-dev was not touched. County panels stay on `cursor/ahrf-county-panels-cf30`.
