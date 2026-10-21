# Home dashboard 3/3: government grants and foundations cards (issue #503)

- Two cards on the staff/admin home from the existing tables (opportunity, pipeline_status, application_draft, strategy_draft): Government grants (Grants.gov ingest, already wired by F-501) and Foundations and private donors (F-502 manual/CSV rows).
- Each lists interesting (open, mental-health terms from lib/grants/topics), new (posted in the last 30 days), saved (pipeline reviewing/pursuing) and started (application DRAFT or strategy draft awaiting approval). No foundation rows stored -> "Source not connected". No new service, no paid API.
- Evidence: lib/home/funding.test.ts. Feature #503 complete across PRs 1-3; no visual polish (redesign on hold).
