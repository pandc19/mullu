import { defineConfig, devices } from '@playwright/test';

// Until the app exists, these run against the clickable prototype, which uses the real packages/core.
export default defineConfig({
  testDir: '.',
  globalSetup: './build.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    locale: 'en-US',
    timezoneId: 'America/Guayaquil',
    trace: 'retain-on-failure',
  },
});
