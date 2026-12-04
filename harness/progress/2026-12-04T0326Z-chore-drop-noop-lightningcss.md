# next.config.ts: lightningCssFeatures stays, now with a comment saying why (#21)

- #21 proposed removing `experimental.lightningCssFeatures`, because Next warns that it "has no effect" without `useLightningcss`.
- Tried it in #25. `next build` CSS was the same, but e2e failed: `tokens.spec.ts:3` got `lab(28.8769 -19.7702 7.7936)` where it expects `oklch(0.38 0.06 160)`. The dev server (Turbopack), which e2e runs against, does apply the option, so the warning is misleading.
- Result: the option stays, and a comment in `next.config.ts` records why. The startup warning is expected.
