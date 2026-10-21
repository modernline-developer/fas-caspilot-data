# Stale session claims guard

- Root cause (QA-confirmed): the access token had no app_metadata.role, so RLS (app_role() from auth.jwt()) returned zero rows while getUser() let the user in.
- Middleware now compares token app_metadata role/org_id (getClaims) against getUser().app_metadata. On mismatch it calls refreshSession() once; if claims still differ or refresh fails it signs out and redirects to /login?reason=stale ("Your session is out of date. Please sign in again.").
- No refresh when claims match. /login itself is never redirected and the user is signed out first, so no loop.
- Tests: lib/auth/session-claims.test.ts (match, refresh fixes, refresh fails -> sign-out, still differs -> sign-out).
- QA follow-up: guard skipped on /login, /set-password, /api/auth and /api/auth/* (includes /api/auth/set-password); other /api/* return 401 {"error":"session_stale"}. A getClaims error/throw counts as a mismatch (one refresh, then sign-out if it fails again), documented in lib/auth/session-claims.ts.
