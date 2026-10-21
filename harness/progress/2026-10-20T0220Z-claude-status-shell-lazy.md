# #405 follow-up: the root not-found boundary loads the signed-in shell on demand

- Branch `claude/status-shell-lazy`, stacked on #422 (`claude/login-bundle`; gateBase set).
- The root `not-found` boundary ships its client code with every page. It rendered `AppShell` → `ShellFrame` from a server component, so every signed-out page loaded the shell (Sheet dialog, nav, theme menu).
- AppShell's loading moved to `components/shell/ShellLoader.tsx` (frame passed in; `ShellFrame` imported as a type only). `AppShell` passes the real `ShellFrame`, so signed-in pages are unchanged. `StatusFrame` (not-found and /403) passes `LazyShellFrame`, which loads `ShellFrame` with `next/dynamic`.
- Measured with `pnpm build` + `next start`, on top of #422: /login 796,693 → 751,928 bytes (−44,765; 16 → 15 chunks). The not-found entry's chunks went from 146,166 to 69,823 bytes.
- Guard test in `lib/supabase/configured.test.ts`; it fails with the old StatusFrame.
- e2e: status-pages, layout-parity and shell run locally, spaced 5 minutes apart. Back-to-back runs hit local Supabase's sign-in rate limit (30 per 5 min) and fail at sign-in with "Email or password is incorrect"; that is not this change.
