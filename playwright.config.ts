import { defineConfig, devices } from '@playwright/test';

// PLAYWRIGHT_BASE_URL points the suite at a preview deployment; unset, it runs against local `pnpm dev`.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Private-repo runners have 2 vCPUs, so Playwright's default (half the cores) is 1 worker; 2 keeps the suite inside the CI budget.
  workers: process.env.CI ? 2 : undefined,
  // reducedMotion: axe must not sample colours mid-transition after a colour-scheme switch (flaky contrast failures in CI).
  use: { baseURL, trace: 'on-first-retry', reducedMotion: 'reduce' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : { command: 'pnpm dev', env: { STRATEGY_FAKE_LLM: '1' }, url: 'http://127.0.0.1:3000', reuseExistingServer: !process.env.CI },
});
