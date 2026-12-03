# Next 16 file convention: middleware.ts → proxy.ts

- Next 16 deprecates the `middleware` file convention in favor of `proxy`. Every `pnpm dev` and e2e run printed the warning. This rename is what `npx @next/codemod middleware-to-proxy` does.
- `git mv middleware.ts proxy.ts`; the exported function is now `proxy`. Body, `config.matcher` and the Node runtime are unchanged, so the auth and role guards behave exactly as before.
- Tests importing it (`lib/auth/encoded-api-path.test.ts`, `lib/auth/norole-403-status.test.ts`) call `proxy`. The `x-middleware-rewrite` header name is Next's and stays.
- `lib/supabase/middleware.ts` (the Supabase session helper) keeps its name.
- Docs naming the file: `.github/copilot-instructions.md`, `grok/task_packet_template.md`, `harness/COPILOT_ROUTING.md`. Copilot's auth/session boundary now names `proxy.ts`.
- Evidence: typecheck, vitest 1492 passed, `next build` lists `ƒ Proxy (Middleware)` with no deprecation warning. e2e is left to CI.
