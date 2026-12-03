# e2e: six failures after the 2026-10-21 UI changes (stacked on fix/main-db-tests)

The first full e2e run in the new repo (#19, CI run 47201092592) had 6 failures that fail on all 3 attempts. All of them trace to UI commits made directly on main on 2026-10-21 without updating the specs:
- **Sign out 40px at 1280** (`tokens.spec.ts`): 7fcad10 moved Sign out to /settings with the default button size (`lg:h-10`). Now `size="lg"` (44px at every width) on /settings and /403, like Sign in.
- **Controls under 44px at 375** (`home.spec.ts` /staff and /admin; `shell.spec.ts` min target 15px with the sheet open): the home Funding, News and Funders cards (#503 series) added plain text links (~15–20px tall). They now get `inline-flex min-h-11 items-center`, so the look is the same (D-057 design hold) and the hit area is 44px.
- **Match list** (`match-card-layout.spec.ts`, `strategy.spec.ts`): 57af5dc gave each match its own page. It dropped `data-hydrated` from the list (D-034: tests act only after hydration) and moved "Draft a response strategy" to the grant page. `data-hydrated` is restored. strategy.spec opens the grant page before drafting. match-card-layout checks that the card links to the grant page instead of looking for the button.
- Not changed: the 6 flaky specs (gallery hint, knowledge axe, layout-parity goto, match-explanation URL, role-redirect sign-in) all passed on retry. They look like slow-runner timeouts.
- Evidence: typecheck, lint, vitest. e2e not run locally (the machine was overloaded: load average 22, browser launch timed out). This PR's CI is the check.
