# Funders & Donors 4a: SSRF-safe fetch helper with DNS pinning (issue #503, split from #511)

- Split from #511 to stay under D-012 (QA). Stacked on #510; #511 (watch run loop) now stacks on this PR.
- lib/funders/safe-fetch.ts: manual redirects (at most 3, each hop checked), http/https only, no credentials, every DNS answer must be public (loopback, RFC1918, CGNAT, link-local incl. 169.254.169.254, multicast, IPv6 ULA/link-local, IPv4-mapped, NAT64, 6to4 blocked), body streamed and cut at the cap.
- DNS rebinding closed: each hop resolves once; the request goes through an undici Agent whose connect lookup returns only that checked address. SNI and Host stay the hostname. New dependency: undici ^7 (fetch + Agent).
- Evidence: lib/funders/safe-fetch.test.ts (mocks and a loopback test server only). A lookup answering public, then private, never dials the private address; the dial is intercepted, so no packet leaves the box.
- Restack: merged #509; removed all CSV import code from closed #510 (FunderImport UI, { rows } route branch, lib/funders/csv.ts + tests, progress entry). Kept only the (org_id, name_key) unique key migration (made idempotent), which the seed upsert (#515) uses.
