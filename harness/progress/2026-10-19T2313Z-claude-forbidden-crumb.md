## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #87 403 breadcrumb reads "No access"
The 403 page renders at the blocked URL (middleware rewrite), so the shell crumb named the page the user was blocked from ("Home", "Admin · Overview").

Did:
- `lib/shell/nav.ts`: `NO_ACCESS_CRUMB = "No access"`. `crumbFor(role, pathname, fallback, forbidden = false)` returns it for any role when `forbidden`. No role still wins with "Account not set up".
- The flag rides `app/403/page.tsx` (role branch only) → `StatusFrame forbidden` → `AppShell forbidden` → `ShellFrame forbidden` → `crumbFor`. That is the breadcrumb path; no other page passes it.
- `docs/design/specs/DS-04.md`: the rule, under Scope.

Tests:
- `lib/shell/nav.test.ts`: every role × five paths reads "No access" when forbidden; three no-role strings keep "Account not set up".
- `tests/e2e/status-pages.spec.ts`: board on `/staff` (403) shows the crumb "No access".
- Local: status-pages, route-guards and shell 16/16 (shell passed on its own; one timeout in the parallel run, the known main flake from #361).

Left: none. Decisions: none.
