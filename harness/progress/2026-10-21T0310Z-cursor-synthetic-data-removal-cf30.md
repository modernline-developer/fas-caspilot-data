# cursor/synthetic-data-removal-cf30: synthetic inventory and unrun cleanup (Refs #481)

- Inventory: `docs/SYNTHETIC_DATA_INVENTORY.md` marks each synthetic artifact keep, remove, or test-only.
- Methodology labels "Synthetic data" only when the stored need-score version name contains `synthetic`. A real version on preview is not labeled synthetic and does not invent scores. No approved config still returns null. A `v2-synthetic` row still shows the label, so a database that still has synthetic rows and one that does not both render.
- `scripts/cleanup-synthetic.mjs` is outside migrations. Dry-run prints counts. Apply deletes synthetic fact rows and does not delete `auth.users`, the two QA org shells, `geo_county`, or `fas_service_county`. It refuses fas-prod. It was not run against local Supabase, fas-dev, or fas-prod.
- `supabase/seed.sql` is marked local and CI only. QA logins stay: admin, staff, board, other, other-admin, norole, and org-norole at example.test. `pnpm seed:synthetic` still refuses a non-local host.

Left: moving `COUNTIES` out of `lib/synthetic`; removing the preview chrome badge and the login example figure; deleting seed fact rows and test fixtures (they stay so local and CI tests keep running); running the cleanup script, which waits on George.
