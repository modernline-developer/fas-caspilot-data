# 2026-10-21T0846Z — live-site QA FAIL @ febebed: login footer wording + AHRF staff row

- Branch cursor/login-synthetic-ahrf-row-cf30.
- app/login/page.tsx: the example card footer reads "n 64 · example" instead of "synthetic" (login.spec updated).
- lib/need-map/ahrf-panel.ts: removed the staff "AHRF and need score v2 mismatch" row (source years differ and v2 is not used); unit and e2e tests now assert the row is absent.
