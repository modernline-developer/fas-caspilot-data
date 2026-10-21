## 2026-10-18 04:54 (UTC) — Claude Code (cloud, Engineer) — Set your password page for invite and recovery links
The login page tells new board members to "use the link in your invitation email to set a password", but no page handled that link. This adds one. Invite-only: no sign-up form.

Did:
- **Shared rules** `lib/auth/password-rules.ts`: `MIN_PASSWORD_LENGTH = 12`, `PASSWORD_RULES` (length, lowercase, uppercase, digit, symbol from Supabase's set ``!@#$%^&*()_+-=[]{};'\:"|<>?,./`~``), `validatePassword(p) → { valid, failed }`. Matches the fas-dev Auth policy George set.
- **Email link landing** `app/auth/confirm/route.ts` (GET): `?token_hash=…&type=invite|recovery` → server `verifyOtp` sets the httpOnly cookie session (same server client and cookie options as `/api/auth/login`) → `/set-password`. Any other type or a failed token → `/set-password?error=link`.
- **Page** `app/set-password/page.tsx`: new-password field with Show/Hide, live checklist, "Save password". Also reads an implicit-flow link (`#access_token=…&refresh_token=…&type=invite|recovery`), clears the hash, and sends the tokens with the password so the server makes them the cookie session. A `#error=…` hash, `?error=link`, or a 401 shows "This link has expired or was already used" with a link to sign in. No browser Supabase client is created on this page, so tokens never land in readable storage.
- **Checklist** `components/auth/PasswordChecklist.tsx`: icon + words ("done" / "not yet", screen-reader text) per rule, so color is not the only signal; a polite live region announces "n of 5 password requirements met"; the field points at the list with `aria-describedby`. Colors are tokens only (`--muted-foreground`, `--success`) in `app/globals.css`.
- **API** `app/api/auth/set-password/route.ts` → `lib/auth/set-password.ts`: JSON-only POST (415 otherwise); re-checks the rules; optional `setSession` from link tokens; `supabase.auth.updateUser({ password })`. Errors: `weak_password` → "Choose a stronger password." with the rules in plain words; `same_password`; rate limit; no session / bad token → 401 expired link. Success returns the role home (`/admin`, `/staff`, `/board`, or `/` with no role), and the page goes there.
- **Middleware**: `/set-password`, `/auth/confirm`, `/api/auth/set-password` added to `PUBLIC_PATHS` and to `NOROLE_ALLOWED` (an invited user may not have a role yet). The API itself refuses without a valid session.

Tests:
- `lib/auth/password-rules.test.ts`: each rule, 11 vs 12 characters, all 32 symbols, space/é/€ not symbols, non-ASCII letters not counted.
- `lib/auth/set-password.test.ts` (Supabase mocked): happy path and role homes, link tokens set before update, `weak_password` mapped to the plain message, client-side rule failure never calls Supabase, expired link, bad body, `same_password`, rate limit, route allowlists.
- `tests/e2e/set-password.spec.ts` (API mocked with `page.route`): checklist states and live status, axe clean, happy path posts the password + link tokens and navigates, `weak_password` alert is focused, expired-link hash. Passed locally (3/3) against `pnpm dev` without Supabase.

State: lint, typecheck and unit tests (1149) green. Hand-written diff 397 lines. `test:db` and the rest of e2e run in CI; no local Supabase in this shell.

Left (needs an admin, not code):
- **Email templates on fas-dev.** For the server (`token_hash`) flow, set the Invite and Reset Password templates' link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` (and `type=recovery`). With the default `{{ .ConfirmationURL }}` templates, set the redirect to `<site>/set-password`; the page handles that hash flow too.
- **Redirect URLs.** Add `<preview or prod origin>/set-password` and `/auth/confirm` to Supabase Auth → URL Configuration → Redirect URLs.
- There is still no "Forgot password?" request form; recovery links work once an admin sends one.
Decisions: none new.

QA fix (2026-10-18, after QA FAIL @ ac1f732):
- **Link sessions only.** `isLinkSession(amr)` in `lib/auth/set-password.ts`: the JWT `amr` claim (via `getClaims()`) must hold an emailed-link entry (`otp`, `invite`, `recovery`, `magiclink`; see the CI fix below) from the last hour. Middleware checks it for `/set-password` (otherwise 307 to `/set-password?error=link`, which shows only the expired notice) and `/api/auth/set-password` (otherwise 401); `setPassword()` checks it again before `updateUser`. A password sign-in, no session, or an old link session can no longer reach the form or change the password. `updateSession` reads the claims only on those two routes.
- **Implicit-flow `#access_token` links dropped.** Middleware cannot see a URL hash, so the only way in is `/auth/confirm?token_hash=…&type=invite|recovery`. The fas-dev Invite and Reset Password email templates **must** use that link (was optional).
- **Tests.** Unit: password session, no `amr`, string `amr`, link older than an hour all refused (401, `updateUser` not called); recovery allowed. e2e `tests/e2e/set-password.spec.ts` now runs against real local Supabase: admin `generateLink({ type: 'invite' })` (no email sent) → `/auth/confirm` → form → save → sign in with the new password; staff password session gets the expired notice and a 401 from the API; no session and a bad token get the expired notice. `layout-parity.spec.ts` covers `/set-password?error=link` at 375/800/1024/1440.
- Not run here: the new e2e cases need local Supabase (no Docker in this shell); CI runs them. The signed-out layout-parity case passed locally.
- CI fix: the invite e2e landed on the expired notice because GoTrue's POST `/verify` (what `verifyOtp` with a `token_hash` calls) always issues the session with `amr` method `otp`, not `invite`/`recovery` (`internal/api/verify.go`, `issueRefreshToken(..., models.OTP, ...)`). `isLinkSession` now accepts `otp`, `invite`, `recovery` or `magiclink` from the last hour: each proves control of the email inbox, like a recovery link. A password sign-in is still refused.

Design fix (2026-10-19, after DESIGN CHANGES @ 7f6c638):
- **44 px link.** `a[data-slot=login-help]` is `inline-flex`, `min-height: var(--tap-min)`, so "Go to sign in" (the only action on the expired notice) is a 44 px target. The global `:focus-visible` ring is unchanged.
- **Focus on a repeat error.** `fail()` sets the error and bumps `errorCount`; the focus effect depends on both. Before, the same shared error constant twice kept one reference, so focus stayed on the button.
- **Tests.** `tests/e2e/set-password.spec.ts`: the expired notice's link is at least 44 px tall; a weak password submitted twice (page check), then a server weak_password, focuses the alert each time. Both failed before the fix and pass after it (set-password spec 4/4 locally against real Supabase).
