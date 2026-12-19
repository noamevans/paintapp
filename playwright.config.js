const { defineConfig, devices } = require('@playwright/test');
const { assertDisposableDatabase } = require('./tests/support/test-database');

// The suite seeds and deletes rows, so refuse to start against anything but a local database.
assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'local-e2e-only-session-secret';
// Not 4173 (Vite preview's default), so a locally reused server is really ours.
process.env.E2E_PORT ||= '4391';
const baseURL = `http://127.0.0.1:${process.env.E2E_PORT}`;

module.exports = defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  globalTeardown: './tests/e2e/global-teardown.js',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], browserName: 'chromium' } }
  ],
  webServer: {
    command: 'node scripts/e2e-server.js',
    url: baseURL,
    reuseExistingServer: !process.env.CI
  }
});
