import { defineConfig, devices } from '@playwright/test';

/**
 * Phase 4B - MyanAnts webhook contract test config
 *
 * Strategy: Mock-only contract tests (no real handler, no real DB).
 * Real environment verification: scripts/webhook-health-check.sh post-deploy.
 *
 * Run: npx playwright test
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['github'], ['html']] : 'list',
  timeout: 10_000,

  projects: [
    {
      name: 'contract',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
