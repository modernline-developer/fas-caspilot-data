# LLM bake-off 2026-10-18 (F-508i, D-003)

Decision rule: The provider with higher citation accuracy wins; a tie goes to the higher QA rubric mean (D-003 memo).
Automatic leader: gemini

| Provider | Runs | Skipped | Schema valid | DRAFT | Citation accuracy | Copy hits | Inferences separated / misplaced | Mean latency ms | Tokens in / out |
|---|---|---|---|---|---|---|---|---|---|
| gemini | 5 | 0 | 5/5 | 5 | 100.0% (58/58) | 0 | 14 / 0 | 42740 | 7888 / 4681 |
| openrouter | 5 | 0 | 2/5 | 0 | 89.5% (17/19) | 0 | 7 / 0 | 38217 | 7811 / 11032 |

## Skipped runs
- none

Drafts for the human review are beside this file; score them with harness/audits/llm-bakeoff-rubric.md.
