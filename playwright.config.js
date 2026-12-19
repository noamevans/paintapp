const { defineConfig, devices } = require('@playwright/test');
process.env.SESSION_SECRET ||= 'local-e2e-only-session-secret';

module.exports = defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  globalTeardown: './tests/e2e/global-teardown.js',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome']
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], browserName: 'chromium' } }
  ],
  webServer: {
    command: 'node scripts/e2e-server.js',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI
  }
});
