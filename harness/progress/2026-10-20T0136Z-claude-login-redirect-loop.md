# #73 item 1: e2e for /login?redirect=/login

- Branch `claude/login-redirect-loop` from main e961620. Test-only change in `tests/e2e/login.spec.ts`.
- Sign-in from `/login?redirect=/login` lands staff, admin and board on their role homes with no loop.
- Signed in, `/login?redirect=` pointing at `/login`, a nested `/login?redirect=…` or `/login#…` reaches the role home in exactly one redirect. With the `/login` guard in `signedInLoginTarget` removed, this test fails (2 hops instead of 1), so it guards that rule.
- Item 2 of #73 (norole gets HTTP 200 on /403 itself) is a product decision; raised on #73 rather than changed here.
