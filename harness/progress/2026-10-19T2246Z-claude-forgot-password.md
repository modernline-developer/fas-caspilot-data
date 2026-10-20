## 2026-10-19 (UTC) — Claude Code (cloud, Engineer) — #57 Forgot password route (stacked on #352)
The login page had no way to reset a forgotten password (#57). #352 already turns a recovery link into "Set your password"; this adds the front half.

Did:
- **Page** `app/forgot-password/page.tsx`: email field, "Email me a reset link". Afterwards it shows "Check your email." with the same words whether or not an account exists, and links back to sign in.
- **API** `app/api/auth/forgot-password/route.ts` → `lib/auth/forgot-password.ts` `requestReset`:
  - JSON only (415 otherwise); trims and lowercases the email; a malformed one gets 400 "Enter a valid email address." without calling Supabase.
  - Calls `resetPasswordForEmail`. Sent, `user_not_found` and any Supabase error (rate limit, send failure) answer the same 200, so the form never reveals who has an account (only a real account reaches the send); the error code is logged without the address. 503 only when there is no Supabase client.
- **Routes**: `/forgot-password` and `/api/auth/forgot-password` added to `PUBLIC_PATHS` and `NOROLE_ALLOWED` in `lib/auth/role-guards.ts`.
- **Login** shows "Forgot password?" under Sign in. The expired-link notice on `/set-password` now also offers "Email me a new reset link".
- **Email template** (local Supabase): `supabase/templates/recovery.html` via `[auth.email.template.recovery]` in `supabase/config.toml`. Its link is `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`, the server-side flow #352 requires.

Tests:
- `lib/auth/forgot-password.test.ts`: sent; unknown email answers the same; bad bodies never call Supabase; rate limit and send failure answer the same as unknown (QA FAIL @ 50a232d); no client → 503; route allowlists.
- `tests/e2e/forgot-password.spec.ts`, against real local Supabase and its Mailpit inbox:
  - the login link opens the page, axe clean, a malformed email shows a focused alert;
  - an unknown email gets the same notice;
  - a real reset email is read from Mailpit, its link lands on Set your password, the new password signs in and the old one no longer does.
- Local runs: `forgot-password`, `set-password` and `login` specs 15/15; `layout-parity`, `route-guards`, `role-redirect` and `status-pages` 34/34.

Left (needs an admin, not code):
- **fas-dev Reset Password template** must use the same `/auth/confirm?token_hash=…&type=recovery` link (#352's note already says so for invites).
- **SMTP**: fas-dev sends Auth email through Supabase's default sender, which is rate-limited. Real use needs custom SMTP; that is George's call (outbound email).

Decisions: none new.

Design follow-through (2026-10-19): merged #352's DS-27 fix (b392a38). The 44 px rule now covers `a[data-slot=login-forgot]` too ("Forgot password?" on login, "Email me a new reset link" on the expired notice). e2e checks the login link is at least 44 px tall, and that a malformed email submitted twice focuses the alert both times (the error clears before each request, so it already re-focused; the test pins it). Auth specs 15/15 locally.
