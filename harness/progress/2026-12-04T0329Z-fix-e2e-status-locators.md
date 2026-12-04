# e2e: upload.spec.ts locators no longer collide with the dev indicator or a hint button

- main CI run 47226840698 (at 1ce7e6f) failed `upload.spec.ts:57` on all 3 attempts; the next two main runs passed it.
- Attempt 1: `getByRole('status')` matched 2 elements, the "Saved 2 rows as batch …" line and Next's dev "Rendering…" indicator (`span[role=status]`). Now filtered to the status that starts with "Saved".
- Retries: `getByRole('button', { name: 'Save' })` also matched a `hint-trigger` whose name contains "Save". Now `exact: true` (both uses).
- Test-only. typecheck green; CI e2e is the check.
