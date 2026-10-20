## 2026-10-19 (UTC) — Claude Code (cloud, build lead) — F-403 evidence packet PDF: browser print counts (D-004 amendment) + print path held to the export assertions (Refs F-403)
George, 2026-10-19 (this session): "go with option 1 for the PDF" — the PDF is the print-optimized packet page saved with the browser's Print → Save as PDF; no server-side headless Chromium. Recorded as an amendment under D-004 in `harness/DECISIONS.md`.
Did:
- Closed the one gap: the DOCX/CSV route refused a packet that fails `assertPacket` (422), but the print page rendered and printed it. `/staff/packets` now runs `assertPacket` too; a failing packet stays on screen with a `PacketRefused` alert (kinds of problem only, never the offending text), loses the Print / Save as PDF button, and is `print:hidden` so Ctrl+P prints only the refusal.
- Print / Save as PDF gets the same Info hint as the downloads (`DOWNLOAD_HINTS.pdf`).
Tests: `lib/packets/refused.test.tsx`; `tests/e2e/packets.spec.ts` (AC3 now 5 hints incl. Print / Save as PDF; exact button name). Locally, CI order (`supabase db reset` → `pnpm test:db` → e2e): packets spec 10/10, incl. the Letter PDF per variant; an ad-hoc run on a fresh DB (unsourced methodology figure) confirmed banner on screen, no print button, refusal-only print.
Note: on a database where SAHIE has never loaded, the methodology weight figure has no as-of date, so the packet (and the DOCX, as before) is refused; CI passes because `test:db` records a SAHIE success first.
Left: F-403 is `george-before-merge` — George's approval of the merge itself (QA records it). Visual PDF page snapshots are the existing e2e `page.pdf` artifacts per variant.
Decisions: D-004 amendment (George, 2026-10-19).

Design fix (2026-10-19, after DESIGN CHANGES @ 576c00e and QA FAIL):
1. **Blocking: no downloads on a refused packet.** `packetActions(violations)` in `components/packets/PacketRefused.tsx` returns all three actions (print, docx, csv) or none. The page renders only what it returns, so a refused packet keeps just Update. Before, the Word and CSV links stayed and led to the export route's 422.
2. **Refusal placed under the controls**, before the grant note (`GrantAsks`), next to the missing buttons.
3. **Warning icon:** `TriangleAlert` (`aria-hidden`) leads the alert in the Alert's icon column.
4. **Copy:** "It failed the privacy and source checks: it would show {kinds}. You can review it below, but it won't print. Tell the engineering team so they can fix the data."
5. **Print hint no longer says "numbered".** `components/packets/print.css` asks for "Page n of N" through `@page` margin boxes, which Chromium ignores (DS-17 open question 2). The hint now reads "One section per page, with the same privacy checks as the downloads."

Tests: `lib/packets/refused.test.tsx`
- `packetActions` gives [] for a refused packet and all three otherwise;
- the refusal copy and its `aria-hidden` icon;
- the hint never says "numbered".
