## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #91 Signed-out bar alignment and signed-out /403 guidance
Did:
- **Signed-out bar** (`app/globals.css`): from 768px the bar's padding is `max(gutter, (100% − 1200px) / 2 + gutter)`, with gutter 24 and then 32 from 1024. The wordmark now sits on the Page content edge at every width: 800 → 24, 1024 → 32, 1440 → 152. The bottom border stays full width; below 768 it is unchanged at 16.
- **Signed-out /403** (`app/403/page.tsx`): the guidance reads "Sign in with an account that has access." (the copy from #91; needs DESIGN APPROVED). Signed-in users keep "Ask your FAS admin to change your role."; "Go to sign in" is unchanged.

Tests:
- `tests/e2e/layout-parity.spec.ts`: on every signed-out page with the bar (404, error) at 375/800/1024/1440, the wordmark's left edge equals the Page left. It failed before the fix (16 vs 24 at 800).
- `tests/e2e/status-pages.spec.ts`: signed-out `/403?from=/admin` shows the new guidance, links to /login and shows the bar. It failed before.
- Local: layout-parity, status-pages and theme 21/21.

Left: the comment on #91 asks for a neutral skeleton while the signed-in error page resolves the session (up to 4 s). That is a separate change, not in this PR.
Decisions: none.
