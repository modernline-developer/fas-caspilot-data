# QA order for merged features, and close-out notes (2026-10-21)

Board note (R9/R10 of the finish plan). Proposals only: Engineer Bot does not post, close or assign. QA gives each verdict; George or the issue owner posts the close-out notes.

State checked with `gh` on 2026-10-21 at about 08:00 UTC against main `31f4858`. All seven features below still read `failing` in `harness/feature_list.json`; none has a feature-level QA PASS yet. The PR verdicts listed are per-PR, not feature verdicts.

## Recommended QA order

| # | Feature | Merged evidence (PR → merge sha; PR-level QA) | Why this position |
|---|---|---|---|
| 1 | F-602 Security review | #432 → 27583c3 (PASS @ 7524567); #409 → ad26d53 (PASS @ e63ab17); #420 → 539f125 (PASS @ 905b52a); #469 → 9855ca6 (no QA verdict comment) | Security gates everything else; all parts are merged. Only #469 needs a fresh look. |
| 2 | F-201 Source registry and failure alerts | #403 → 49ad9fb (PASS @ 5b040dd); n8n address fix #472 → cee4913 (PASS @ 548343e) | Every public-data feature depends on it; both PRs already passed. |
| 3 | F-403 Evidence packet PDF | #410 → df63cfb (PASS @ eff4438) | Browser print is the PDF (D-004); F-605 board launch waits on it. |
| 4 | F-508 Strategy drafts | #353 → da2c67c (PASS @ 7e22550) | Builds on F-403 packets; already passed at PR level. |
| 5 | F-404 DOCX and CSV appendix | #458 → 2d335d6 (no QA verdict comment); route issue #455 closed | Same packet surface as F-403; needs a first QA read of #458. |
| 6 | F-501 Grants.gov ingest | #176 → a55e8e9, #204 → 6cc928e, #382 → 52c1ec6 (PASS @ 59b55d0), #467 → f6cd406 (PASS @ 59a303b) | Waits on the R2 acceptance-evidence PR (#456: scheduled-run proof, raw JSON, rate-limit test). |
| 7 | F-505 Weekly grant digest | #200 → a07439e, #329 → 281647c (PASS @ 2947a8e) | Waits on the R3 inactive-workflow test PR (#457). Sending stays off (george-before-send). |

R7 flips a checklist row only after QA posts a PASS for that feature.

## Close-out notes (for George or the owner to post)

### #400: UI/auth follow-ups packet

> Closing: every item is merged and every source issue is closed. #57 → #411 (262454d), #58 → #416 (973d2a8), #85 → #414 (791d1ad), #87 → #413 (d084086), #91 → #415 (2ab98f1), #101 → #412 (c2c311f); #65 item 1 was already on main and items 2–3 landed in #415. Issues #57, #58, #65, #85, #87, #91 and #101 are all closed.

### #464: keep the QA merge queue current

> Closing: every PR in the queue has merged. #422 (961b8e0), #443 (14320db), #414 (791d1ad), #416 (973d2a8), #415 (2ab98f1), #413 (d084086), #412 (c2c311f), #431 (6123975), #448 (2125b43), #445 (3569647), #450 (39a7479). There is nothing left to keep 0-behind.

### #399: F-403 PDF, then F-508 strategy drafts

> Closing: both halves are merged with QA PASS at the PR head. F-403 → #410 (merged at df63cfb, PASS @ eff4438). F-508 → #353 (merged at da2c67c, PASS @ 7e22550). Feature-level QA for F-403 and F-508 is tracked in the QA order above.
