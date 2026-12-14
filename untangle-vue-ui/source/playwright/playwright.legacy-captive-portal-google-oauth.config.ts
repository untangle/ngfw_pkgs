import { defineConfig, devices } from '@playwright/test'
import config from './playwright.config'

const storageState = process.env.NGFW_STORAGE_STATE || 'playwright/.auth/legacy-admin.json'

export default defineConfig({
  ...config,
  testIgnore: [],
  timeout: 180_000,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  outputDir: 'test-results/legacy-captive-portal-google-oauth',
  use: { ...config.use, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    {
      name: 'setup-auth',
      testMatch: /auth\.setup\.ts/,
      metadata: { ui: 'legacy' },
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-legacy-captive-portal-google-oauth',
      testMatch: /legacy\/captive-portal\/google-oauth\/.*\.spec\.ts/,
      dependencies: ['setup-auth'],
      use: { ...devices['Desktop Chrome'], storageState },
    },
  ],
})
