import { defineConfig, devices } from '@playwright/test'

// Runs against the production build (npm run build first), or against any
// deployed host with PLAYWRIGHT_BASE_URL=https://… npm run test:e2e.
const remote = process.env.PLAYWRIGHT_BASE_URL

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: remote ?? 'http://localhost:4174',
    trace: 'retain-on-failure',
  },
  webServer: remote
    ? undefined
    : {
        command: 'npx vite preview --port 4174 --strictPort',
        url: 'http://localhost:4174',
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /phone/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } }, testIgnore: /phone/ },
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false },
      testMatch: /phone/,
    },
  ],
})
