import { defineConfig } from '@playwright/test';

// Extensions are loaded into a fresh persistent Chromium context per test; see
// tests/e2e/fixtures.ts. Headless by default, `--headed` (npm run test:headed)
// opens real windows. Set SLOWMO=<ms> to slow actions down when watching.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  expect: { timeout: 5_000 },
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
