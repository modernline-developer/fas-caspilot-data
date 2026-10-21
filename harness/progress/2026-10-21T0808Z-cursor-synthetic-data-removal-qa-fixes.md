# 2026-10-21T0808Z — PR #489 QA fixes (issue 481)

- PR: https://github.com/aimogga/fas-evidence/pull/489 (branch cursor/synthetic-data-removal-cf30), QA FAIL comment 6311065512.
- cleanup-synthetic: fas-dev/localhost allowlist, count check (`--expect`), automatic JSON backup before delete, `--restore`, marker/seed-id predicates only, no org-wide deletes, never touches aggregate_submission or org_knowledge, keeps norole2@example.test.
- Merged main (no rebase); script not run on any hosted database. Docs: inventory counts and restore steps, docs/AFTER_SYNTHETIC_REMOVAL.md.
- QA 6311202966: psql reads SQL on stdin (-f -) with a >128 KB restore test; fas-dev expected counts updated (match_result 0, need_score_config 1, drafts 0).
