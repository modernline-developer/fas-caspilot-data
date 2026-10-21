# Home dashboard 3/3: government grants card (issue #503)

- Government grants card on the staff/admin home from the existing tables (opportunity where source = grants_gov, pipeline_status, application_draft, strategy_draft): interesting (open, mental-health terms), new (posted in the last 30 days), saved (pipeline reviewing/pursuing), started (application or strategy in 'DRAFT', the value the DB check constraints allow).
- The foundations card was dropped from this PR: George redefined it as "Funders & Donors" (people and organisations FAS tracks), built in the stacked funder-table PRs.
- Evidence: lib/home/funding.test.ts (lists, DRAFT vs draft, loader error).
