import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['html', { open: 'never' }], ['list']],
  timeout: 5 * 1000,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    instantAnimations: true,
    failFastWhenIdle: true,
  },
  expect: {
    toHaveScreenshot: {
      pathTemplate: 'e2e/snapshots/{testFileName}/{arg}{ext}',
      maxDiffPixelRatio: 0.01,
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 5'] } },
  ],
  webServer: {
    command: 'bun run build && bun run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_JK_URL: 'http://localhost:9999/mock-jk',
      VITE_ADDRESS: 'http://localhost:9990',
    },
  },
})
