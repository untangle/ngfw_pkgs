import { test as setup, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import path from 'node:path'

const authFile =
  process.env.NGFW_REPORTS_CONTEXT_STORAGE_STATE || 'playwright/.auth/reports-context.json'

setup('authenticate to the standalone Reports portal', async ({ page }) => {
  const username = process.env.NGFW_USERNAME
  const password = process.env.NGFW_PASSWORD

  if (!username || !password) {
    throw new Error('Set NGFW_USERNAME and NGFW_PASSWORD before running the Reports-context tests.')
  }

  await page.goto('/auth/login?url=%2Freports%2F&realm=Reports', {
    waitUntil: 'domcontentloaded',
  })
  await page.locator('input[name="username"], input[placeholder^="Username"]').first().fill(username)
  await page.locator('input[name="password"], input[placeholder^="Password"]').first().fill(password)
  await page.getByRole('button', { name: /login|sign in/i }).click()

  await expect(page).toHaveURL(/\/reports\/(?:#.*)?$/, { timeout: 30_000 })
  await expect(page.locator('#reports-iframe')).toBeVisible({ timeout: 30_000 })

  await fs.mkdir(path.dirname(authFile), { recursive: true })
  await page.context().storageState({ path: authFile })
})
