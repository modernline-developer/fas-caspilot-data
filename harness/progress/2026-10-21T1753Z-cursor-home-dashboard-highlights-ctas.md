# Home dashboard 1/3: key-data highlights and new CTAs (issue #503)

- Staff/admin home gains a "Key data" card: highest approved need score and the highest county on child poverty, uninsured, mental distress and juvenile court filings, each with source and year/vintage from stored rows (lib/home/highlights.ts).
- Staff header CTAs are now Start Application ("Begin a care scholarship application.") and Onboard Provider ("Onboard a new FAS provider."). Neither flow exists, so both point at stub routes /staff/applications/new and /staff/providers/new. Enter a case and Upload data moved to the quick links.
- Evidence: lib/home/highlights.test.ts; tests/e2e/home.spec.ts primary CTA updated. Next: PR 2 news card, PR 3 grants and foundations cards.
