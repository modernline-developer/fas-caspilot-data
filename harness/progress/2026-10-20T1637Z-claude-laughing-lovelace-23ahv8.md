## 2026-10-20 16:37 (UTC) — Claude Code (cloud, Engineer) — D-059: a merge-only head carries the QA PASS forward
Did: Recorded George's choice ("yes option 1") as D-059 in `harness/DECISIONS.md`: after a QA PASS, a merge-only head (only main or the parent merged in, own diff byte-identical, ci and secret-scan green) gets `QA VERDICT PASS @ <new sha> (carried from <old sha>, merge-only)` instead of INCONCLUSIVE and a full re-run. `AGENTS.md` Merge and release, `grok/roles/qa.md` (new step 6) and `grok/roles/engineer_supervisor.md` step 5 say so. Cause: five PRs went INCONCLUSIVE at 16:31 today because the merge-queue agent (#464) moved heads while QA was dispatched.
State: docs only.
Evidence: PR checks (ci, secret-scan); smoke green on main before the change.
Left: QA PASS and merge of this PR; QA re-dispatch on #352, #353, #413, #414 and #467 can use the new rule.
Decisions: D-059.
