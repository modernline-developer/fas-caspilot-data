## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #58 Login alert title semibold with the "!" marker (stacked on #414)
#58 had three DS-03 follow-ups. Items 1 (the "Example" chip on the sample card) and 3 (no "15 minutes" rate-limit numbers; the copy is "Wait a few minutes and try again.") were already on main. This does item 2.

Did: both destructive alerts on `app/login/page.tsx` (sign-in error and sign-in unavailable) lead with a `CircleAlert` icon (`aria-hidden`, `data-slot=alert-marker`), using the existing Alert icon column as on the foundation-import alert. Their titles are `font-semibold`. The shared `AlertTitle` is unchanged, so no other page moves.

Tests: `tests/e2e/login.spec.ts` › bad password at 375/1024/1440 now also checks that the marker is `aria-hidden` and the title weight is 600; axe stays clean. Login spec 10/10 locally.

Left: none. Stacked on #414 because both edit the same alert lines.
Decisions: none.
