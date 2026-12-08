import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the admin panel against the real backend.
 *
 * Run them with `npm run test:e2e` (scripts/e2e.sh), not `npx playwright
 * test` directly: the script first gives the "e2e" tenant a fresh database,
 * then runs the browser in Docker. See tests/e2e/README.md.
 */
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',

  // One worker, in file order. Every test shares the e2e tenant, and a test
  // that counts rows or reads a list must not see another test's records
  // appear halfway through.
  fullyParallel: false,
  workers: 1,

  forbidOnly: !!process.env.CI,
  retries: 0,

  // The dev server compiles a page the first time it is visited, which can
  // take several seconds on its own.
  timeout: 60_000,
  expect: { timeout: 15_000 },

  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],

  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        locale: 'en-US',
        // Every test starts logged in as the tenant owner unless it says
        // otherwise (test.use({ storageState: ... })).
        storageState: 'tests/e2e/.auth/owner.json',
      },
      dependencies: ['setup'],
    },
  ],
});
