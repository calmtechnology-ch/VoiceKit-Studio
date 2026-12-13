import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  expect: {
    timeout: 6000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3199',
    headless: true,
    viewport: { width: 1366, height: 768 },
    actionTimeout: 8000,
  },
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:3199',
    env: {
      PORT: '3199',
      HOST: '127.0.0.1',
    },
    reuseExistingServer: !process.env.CI,
    timeout: 10000,
  },
});
