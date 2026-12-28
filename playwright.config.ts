import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  ...(process.platform === 'win32' ? { workers: 1 } : {}),
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3173',
    hasTouch: true,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], hasTouch: true },
    },
    {
      name: 'webkit',
      timeout: 90000,
      use: { ...devices['Desktop Safari'], hasTouch: true },
    },
  ],
  webServer: [
    {
      command: 'npx tsx tests/e2e/test-server.ts',
      url: 'http://127.0.0.1:3101/health',
      env: { PORT: '3101', KABBO_ALLOWED_ORIGINS: 'http://127.0.0.1:3173' },
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'npm --workspace=client run dev -- --host 127.0.0.1 --port 3173 --strictPort',
      url: 'http://127.0.0.1:3173',
      env: { KABBO_DEV_API_ORIGIN: 'http://127.0.0.1:3101' },
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
