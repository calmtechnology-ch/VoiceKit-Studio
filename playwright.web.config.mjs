import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e-web',
  timeout: 30000,
  expect: {
    timeout: 6000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    headless: true,
    viewport: { width: 1366, height: 768 },
    actionTimeout: 8000,
  },
  webServer: {
    command: 'node tools/preview-web.mjs --base-path /VoiceKit-Studio --port 4174 --host 127.0.0.1',
    url: 'http://127.0.0.1:4174/VoiceKit-Studio/',
    reuseExistingServer: false,
    timeout: 10000,
  },
});
