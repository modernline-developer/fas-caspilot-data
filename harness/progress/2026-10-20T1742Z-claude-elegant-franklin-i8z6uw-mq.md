# claude/elegant-franklin-i8z6uw-mq: CI runs on the main merge queue

- George asked (2026-10-20, about 11:40 AM MT) to turn on GitHub's merge queue for `main`, to stop open PRs falling behind main after every merge.
- `.github/workflows/ci.yml` now also triggers on `merge_group`, so `ci` and `secret-scan` run on the queued merge commit. A queue run is not a `pull_request` event, so it always takes the full path, never docs-only.
- `scripts/ci-structure.mjs` (the #447 guard) now requires the `merge_group` trigger with no types filter; a new test in `scripts/ci-structure.test.mjs` covers dropping or filtering it.
- Left for George (repo settings, which agents cannot change): Settings → Rules → the `main` ruleset (or branch protection) → turn on "Require merge queue", keep `ci` and `secret-scan` as required checks. Steps are in the PR body.
