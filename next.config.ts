import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server is opened at 127.0.0.1. Without this, Next blocks
  // the client runtime and the page cannot hydrate.
  allowedDevOrigins: ["127.0.0.1"],
  // Keep the repo AGENTS.md. Next must not rewrite it on `pnpm dev`.
  agentRules: false,
  experimental: {
    // Keep, despite Next's "has no effect without useLightningcss" warning: removing it makes the
    // dev server (which e2e runs against) turn the oklch tokens into lab(), and tokens.spec.ts fails
    // (PR #25, 2026-12-03). `next build` output is the same either way.
    lightningCssFeatures: { exclude: ["oklab-colors"] },
    // Next 16.5 appends an upgrade-reminder section to AGENTS.md on
    // `next dev` unless this is false. Same reason as agentRules above.
    agentUpgrade: false,
  },
};

export default nextConfig;
