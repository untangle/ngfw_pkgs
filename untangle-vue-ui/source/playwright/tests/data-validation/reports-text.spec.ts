import { test, expect } from '@playwright/test'
import { openFirstTextReport, uiReadyTimeout } from '../../fixtures/reports'

test.describe.configure({ timeout: 90_000 })

test('TEXT report renders its resolved text content', async ({ page }) => {
  await openFirstTextReport(page)

  const textContent = page.locator('.report-text-content')
  await expect(textContent).toBeVisible({ timeout: uiReadyTimeout })
  await expect(textContent).not.toContainText(/\{\d+\}/)
})
