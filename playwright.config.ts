import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

/*
 * A Chromium already on the machine, where there is one. The path used to
 * be written in unconditionally, so on any other machine — a GitHub runner
 * included — every journey failed to launch a browser. Unset, Playwright
 * uses the one `npx playwright install` put in its own cache.
 */
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const executablePath = process.env.PW_CHROMIUM_PATH ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined)

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL,
    // The sandbox proxy blocks Google Fonts, so waiting for full network
    // idle never resolves here.
    actionTimeout: 15_000,
    launchOptions: executablePath ? { executablePath } : {},
  },
  /* Start the built site when nothing is serving already, so `npm run
     test:e2e` works straight after `npm run build` — in CI, where nothing
     else starts it, and locally. Point E2E_BASE_URL elsewhere to test a
     deployment instead. */
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run start',
        url: `${baseURL}/api/health?live=1`,
        reuseExistingServer: true,
        timeout: 60_000,
      },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 5'] } },
  ],
})
