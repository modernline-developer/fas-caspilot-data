# 2026-10-21T0815Z — restore cleanup-synthetic checks after #489

- Follow-up to PR #489 (merged as 93e1ac6), branch cursor/cleanup-synthetic-test-restore-cf30.
- tests/db/cleanup-synthetic.test.ts: brings back the post-rollback checks for example-monthly-source and admin@example.test.
- scripts/cleanup-synthetic.test.mjs: `--apply` aborts when any table has no expected count.
