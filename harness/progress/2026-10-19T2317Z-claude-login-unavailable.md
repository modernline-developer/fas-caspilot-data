## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #85 Login shows "Sign-in is temporarily unavailable." on an outage
When `/api/auth/login` failed or Auth was down, the login page said "Email or password is incorrect.", which sends people hunting for a typo that isn't there.

Did:
- `lib/auth/login-errors.ts`:
  - `UNAVAILABLE_HINT` ("Try again in a few minutes.") and `LOGIN_UNAVAILABLE`.
  - `mapLoginError` returns it for Auth 5xx, supabase-js status 0 or `AuthRetryableFetchError`. Bad credentials and unknown errors stay generic; rate limits are unchanged.
- `app/api/auth/login/route.ts`: no Supabase client (not configured) → 503 `LOGIN_UNAVAILABLE` (was the generic "incorrect"); an Auth outage → 503 instead of 401.
- `app/login/page.tsx`: any 5xx (including a bodyless proxy 502) or a failed fetch shows `LOGIN_UNAVAILABLE`. The not-configured alert reuses `UNAVAILABLE_HINT`; the copy is unchanged.

Tests:
- `lib/auth/login-errors.test.ts`: four outage shapes map to unavailable. The old case that pinned a 500 to "incorrect" moved there. The raw-text guard now also covers a 500.
- `tests/e2e/login.spec.ts`: a 503 JSON reply, a bodyless 502 and a refused connection each show "Sign-in is temporarily unavailable." with focus on the alert, never "incorrect".
- Local: login + auth-roles 15/15.

Left: #409 (F-602) also edits `app/api/auth/login/route.ts` (adds `loginRefusal` at the top). Whichever merges second takes a small merge of main.
Decisions: none.
