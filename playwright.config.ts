import { defineConfig, devices } from '@playwright/test';

/** Browser tests against the production build, with a pretend Hevy (tests/e2e/hevy.ts). No account needed.
 * The service worker is off, except in the test about it: in WebKit it hides requests from the pretend Hevy. */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'en-GB', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', trace: 'retain-on-failure' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
});
