import { defineConfig, devices } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

function loadLocalEnvironment() {
  const configuredPath = process.env.NGFW_ENV_FILE
  const environmentPath = configuredPath
    ? path.resolve(configuredPath)
    : path.resolve(__dirname, '.env.ngfw.local')

  if (!fs.existsSync(environmentPath)) return

  for (const line of fs.readFileSync(environmentPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!match || line.trimStart().startsWith('#')) continue

    const [, name, rawValue] = match
    let value = rawValue
    if (
      value.length >= 2 &&
      ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"')))
    ) {
      value = value.slice(1, -1)
    }

    // Explicit shell/CI values always override appliance-local defaults.
    if (process.env[name] === undefined) process.env[name] = value
  }
}

loadLocalEnvironment()

const baseURL = process.env.NGFW_UI_URL || 'http://localhost:9090/console/'
const reportsContextBaseURL = process.env.NGFW_REPORTS_CONTEXT_URL || 'http://localhost/reports/'
const authFile = process.env.NGFW_STORAGE_STATE || 'playwright/.auth/admin.json'
const reportsContextAuthFile =
  process.env.NGFW_REPORTS_CONTEXT_STORAGE_STATE || 'playwright/.auth/reports-context.json'
const isCI = process.env.CI === 'true'

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    headless: isCI,
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: 'setup-auth',
      testMatch: /auth[.]setup[.]ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'setup-reports-context-auth',
      testMatch: /reports-context[.]setup[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: reportsContextBaseURL,
      },
    },
    {
      name: 'interfaces',
      dependencies: ['setup-auth'],
      testMatch: /interfaces[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
    {
      name: 'reports',
      dependencies: ['setup-auth'],
      testMatch: /reports[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
    {
      name: 'reports-data-validation',
      dependencies: ['setup-auth'],
      testMatch: /data-validation[\\/]reports-.+[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
    {
      name: 'reports-validation',
      dependencies: ['setup-auth'],
      testMatch: /validation[\\/]reports-editor[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
    {
      name: 'reports-crud',
      dependencies: ['setup-auth'],
      testMatch: /crud[\\/]reports-create[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
    {
      name: 'reports-context',
      dependencies: ['setup-reports-context-auth'],
      testMatch: /reports-context[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: reportsContextBaseURL,
        storageState: reportsContextAuthFile,
      },
    },
    {
      name: 'interfaces-crud',
      dependencies: ['setup-auth'],
      testMatch: /crud[\\/]interfaces-vlan[.]spec[.]ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authFile,
      },
    },
  ],
})
