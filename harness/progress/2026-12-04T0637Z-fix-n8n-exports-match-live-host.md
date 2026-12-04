# n8n exports call fas-evidence.vercel.app, as the live workflows do

- A read-only comparison (2026-12-04) of every live n8n workflow against `n8n/*.json` found that 14 workflows call `https://fas-evidence.vercel.app/...` live, while the exports still said `fas-caspilot-data.vercel.app` (left in place on purpose by the 10-21 rename, #490 in the old repo). Both hosts answer `/api/health` today. Re-importing an export would have switched a schedule back to the old host without anyone noticing.
- Exports and the tests that pin their URL now use `fas-evidence.vercel.app`. History docs, design review manifests and the polite-fetch User-Agent are unchanged.
- Other drift found: `ingest-failure-alert` live still targets aimogga/fas-caspilot-data (owner and list URL) with the dead aimogga credential. That's #6; the export is already correct (#4). The remaining differences are n8n leaving out default values.
- Evidence: vitest 1502 passed, lint clean.
