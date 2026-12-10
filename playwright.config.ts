import { defineConfig, devices } from '@playwright/test'

const port = 4199
const host = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: host,
    actionTimeout: 8000,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1100 } } },
    { name: 'android', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium', deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port ' + port,
    url: host,
    reuseExistingServer: false,
    env: { APP_ORIGIN: host, DEMO_WHATSAPP_NUMBER: process.env.TEST_DEMO_WHATSAPP_NUMBER ?? '08000000000' },
    timeout: 45000,
  },
})
