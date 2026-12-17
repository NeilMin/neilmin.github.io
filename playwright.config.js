// playwright.config.js — E2E tests for blog animation stagger

const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:1313',
    trace: 'on-first-retry',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  // The same site with made-up reviews, for reviews.spec.js. Started and stopped by Playwright.
  webServer: {
    command: 'hugo server --config hugo.toml,tests/fixtures/reviews/hugo.toml --port 1414 --renderToMemory --disableLiveReload --watch=false',
    url: 'http://localhost:1414/reviews/',
    reuseExistingServer: !process.env.CI,
  },
});