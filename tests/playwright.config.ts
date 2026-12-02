import { defineConfig } from '@playwright/test';

// Run through the npm scripts (`npm test`, ...), which pass `-c tests` so this config is used.
// Extensions are loaded into a fresh persistent Chromium context per test; see e2e/fixtures.ts.
// Headless by default, `--headed` (npm run test:headed) opens real windows. Set SLOWMO=<ms> to
// slow actions down when watching. Paths here are relative to this file.
export default defineConfig({
  testDir: './e2e',
  outputDir: './output/results', // traces, screenshots, error context of failed tests
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './output/report' }]],
  expect: { timeout: 5_000 },
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
