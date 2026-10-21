# FAS Evidence rename, LICENSE, and D-015

PR: #490 https://github.com/aimogga/fas-evidence/pull/490

Changed:
- Product wording now says FAS Evidence. The PRD owner is Family Advocacy Services (FAS), Utah, built and donated by George Mogga. The admin row is George / FAS admin.
- `GET /api/health` reports `service: "fas-evidence"`. `package.json` name is `fas-evidence`, with `"license": "UNLICENSED"` and `"private": true`.
- `LICENSE` at the repo root: proprietary, owned by Family Advocacy Services, donated by George Mogga, not licensed for use outside FAS.
- D-015 keeps FAS-only use, grants, no resale and no paid product, and adds purpose (3): tracking court-referred Care Scholarship cases through to the provider's outcome report to the court. Individual-level rows stay blocked until counsel answers. Until then only aggregate and synthetic data are used. Decided by George Mogga, 2026-10-21.
- D-001 carries the note *(superseded: product is FAS Evidence, FAS-owned)*. Historical lines in `harness/DECISIONS.md` and `harness/DECISION_MEMOS.md` that called the product, owner or seller CasePilot are reworded. The 2026-10-08 choice of accounts is otherwise left as history. `harness/progress.md` is frozen (D-041) and was not edited.
- Local Supabase `project_id` in `supabase/config.toml` is `fas-evidence`.

Not changed, for the move to FAS-owned accounts:
- Supabase org name Casepilot (fas-dev, fas-prod).
- The n8n host n8n.casepilot.io.
- The live sender george@casepilot.io.
- The repo slug `fas-caspilot-data` and the `fas-caspilot-data.vercel.app` URLs.

Left: the applied migration `supabase/migrations/20261015190000_f207_ut_courts_terms.sql` still names CasePilot in its opening comment. Applied migrations are not edited.
