## 2026-10-20 01:23 (UTC) — Claude Code (cloud, Engineer) — F-404 "opens cleanly" checked by a real word processor (Refs F-404)
The QA sweep (2026-10-19) left F-404 failing on one AC: "Opens cleanly in Word and Google Docs" was never recorded.
Did: new test block in `lib/packets/packets.test.ts`, "DOCX opens in a word processor (F-404)". It writes the three golden packets (grant/county, board, empty) to DOCX with `packetToDocx`, has LibreOffice (headless) reopen them and re-save them as ODT and PDF, then checks: all three convert, each PDF has at least one page per section plus the cover, and the PDF text carries the DRAFT ribbon, the title, every section title and every figure label. It is skipped where `soffice`/`pdftotext` are missing (CI runners), so it adds no CI dependency.
Checked: ran here with LibreOffice and poppler, so it did not skip (16/16 in the file); smoke green (lint, typecheck, 1209 unit tests).
Left: LibreOffice is the automated stand-in for Word. Google Docs import cannot be scripted from this box; QA (or George) uploads one exported packet to Google Drive, opens it with Google Docs, and records the result on the PR.
Decisions: none new.
