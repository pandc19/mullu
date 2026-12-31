import { defineConfig, devices } from '@playwright/test';
import { appUrl } from './settings';

/*
 * app.spec.ts drives the built app. prototype.spec.ts drives the clickable prototype, which is
 * still where new screens are tried first. Both use the real packages/core.
 */
export default defineConfig({
  testDir: '.',
  globalSetup: './build.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: appUrl,
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    locale: 'en-US',
    timezoneId: 'America/Guayaquil',
    // Shorter than a message stays on screen, so one that covers a button fails the test.
    actionTimeout: 5_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'tsx server.ts',
    url: `${appUrl}/api/health`,
    // Never reuse: another server could be on a database with real data.
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
