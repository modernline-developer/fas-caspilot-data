## 2026-10-20 01:12 (UTC) — Claude Code (cloud, Engineer) — TP-0013: one ingest alert per failure streak (Refs F-201, #424)
Packet #424, follow-up 1 of 3 from closed #356. Before this, every failed run opened a new `ingest-alert` issue and sent a new email.
Did:
- `n8n/ingest-failure-alert.json` (still `active: false`): webhook → `List open alert issues` (GitHub getIssues, label `ingest-alert`, state open, `alwaysOutputData`, continue on error) → `Skip if streak open` (Code node: returns no items when an open issue titled `Ingest failed: <source>` exists, so no issue and no email) → the existing `Open GitHub issue` → email chain, unchanged. A failed or empty listing still alerts (fail open). Pull requests and closed issues don't count.
- `Open GitHub issue` now reads the alert from `$('Ingest failure webhook').item.json.body` instead of `$json.body`: its input is now the Code node's item, so `$json.body` would have produced a blank issue. Tested by evaluating its title and body.
- `packages/ingest/ingest-alert.ts`: the app fallback checks the same rule first (`IngestAlert.openStreakIssue`). When the streak's issue is open it logs and opens nothing; when the listing fails it still opens the issue.
- Tests: `ingest-alert-email.test.ts` runs the Code node's own JS (first failure, repeat failure, other source, closed issue, PR, listing error, pairedItem). `ingest-alert.test.ts` covers the fallback (open issue → no POST; other source or PR → POST; 500, non-array, non-JSON or thrown listing → POST) and the node list. 9 of these fail on main's code.
- `harness/NIGHTLY_AUDIT.md` ingest-alerts paragraph: "no streak dedup" replaced by the streak rule.
State: lint, typecheck and unit tests green. No n8n workflow touched on n8n.casepilot.io; no email sent.
Left: QA. After QA PASS, re-import the workflow on n8n.casepilot.io (D-014). TP-0014 (#425, recovered email) and TP-0015 (#426, stale re-alert) build on this.
Decisions: none new.
