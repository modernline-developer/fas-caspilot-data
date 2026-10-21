# #405: trim /login JavaScript

- Branch `claude/login-bundle` from main 80c5e7e.
- Measured with `pnpm build` + `next start`, summing every script the /login HTML loads. Before: 1,074,347 bytes in 17 chunks (matches the issue). After: 796,693 bytes in 16 chunks (256,895 gzip). Modern browsers skip the 112,594-byte `noModule` polyfill chunk, so they download 684,099. docx was never on /login.
- Changes:
  - /login only needs a "Supabase is configured" flag (it signs in through /api/auth/login), so it reads the two public env vars via `lib/supabase/configured.ts` instead of building a supabase-js client. That drops GoTrue/Realtime from the page.
  - `Wordmark` moved to `components/shell/Wordmark.tsx` (ShellFrame re-exports it). /login and `SignedOutFrame` no longer import the whole signed-in shell.
  - The root error boundary (`ErrorFrame`) loads `ShellFrame` with `next/dynamic`; it renders only for a signed-in viewer after the async viewer check.
- What is left: about 456 KB is the Next 16 / React 19 runtime every page ships, so the issue's < ~300 KB target is not reachable by app changes alone. The root `not-found` boundary still adds ~57 KB of signed-in shell (it renders `AppShell` from a server component). The Explain popover/tooltip (~54 KB) stays because the example figure needs it (D-040).
- Tests: `lib/supabase/configured.test.ts` (flag + import guard that fails on the old code). e2e login, auth-roles, auth-cookies, status-pages and layout-parity: 30/30 locally.
