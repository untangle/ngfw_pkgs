import { test, expect, type Locator } from '@playwright/test'
import {
  backToReportsLabel,
  categoryCard,
  isReportDataRequest,
  openFirstReport,
  openFirstReportWithDateRange,
  openReports,
  pushSpaPath,
  returnToReports,
  uiReadyTimeout,
  waitForReportDetails,
} from '../fixtures/reports'

test.describe.configure({ timeout: 90_000 })

async function setVuetifyCheckbox(input: Locator, checked: boolean) {
  if ((await input.isChecked()) === checked) return

  // Vuetify's ripple overlays the native input, so operate the visible label a user clicks.
  const control = input.locator(
    'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " v-input ")][1]',
  )
  await control.locator('label').click()
  await expect(input).toBeChecked({ checked })
}

test('Reports catalog renders categories and report options', async ({ page }) => {
  const reportsPage = await openReports(page)
  const categories = reportsPage.getByTestId('report-category-title')
  const reportOptions = reportsPage.getByTestId('report-option')

  await expect(categories.first()).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportOptions.first()).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportsPage.getByPlaceholder(/search reports/i)).toBeVisible()
})

test('Reports search filters categories and clearing restores the catalog', async ({ page }) => {
  const reportsPage = await openReports(page)
  const categories = reportsPage.getByTestId('report-category-title')
  const search = reportsPage.getByPlaceholder(/search reports/i)

  await expect(categories.first()).toBeVisible({ timeout: uiReadyTimeout })
  const initialCategoryCount = await categories.count()
  expect(initialCategoryCount).toBeGreaterThan(0)

  const firstCategoryName = (await categories.first().innerText()).trim()
  expect(firstCategoryName).not.toBe('')

  await search.fill('__playwright_no_matching_report__')
  await expect(categories).toHaveCount(0)

  await search.fill(firstCategoryName)
  await expect(categories.filter({ hasText: firstCategoryName }).first()).toBeVisible()

  await search.fill('')
  await expect(categories).toHaveCount(initialCategoryCount)
})

test('Selecting a report opens the report details view', async ({ page }) => {
  const reportsPage = await openFirstReport(page)

  await expect(reportsPage).toBeHidden({ timeout: uiReadyTimeout })
  await expect(backToReportsLabel(page)).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page).toHaveURL(/reports(?:\/|$|[?#])/, { timeout: uiReadyTimeout })
})

test('Back to Reports returns from details to the catalog', async ({ page }) => {
  await openFirstReport(page)
  const reportsPage = await returnToReports(page)

  await expect(reportsPage.getByTestId('report-category-title').first()).toBeVisible()
  await expect(page).toHaveURL(/reports(?:$|[?#])/, { timeout: uiReadyTimeout })
})

test('View More expands a category and View Less restores its limit', async ({ page }) => {
  const reportsPage = await openReports(page)
  const viewMore = reportsPage.getByRole('button', { name: /^view more$/i }).first()

  await expect(viewMore).toBeVisible({ timeout: uiReadyTimeout })
  const visibleBefore = await reportsPage.getByTestId('report-option').count()
  await viewMore.click()

  const viewLess = reportsPage.getByRole('button', { name: /^view less$/i }).first()
  await expect(viewLess).toBeVisible()
  expect(await reportsPage.getByTestId('report-option').count()).toBeGreaterThan(visibleBefore)

  await viewLess.click()
  await expect(reportsPage.getByTestId('report-option')).toHaveCount(visibleBefore)
})

test('Category maximize hides other categories and restore shows them', async ({ page }) => {
  const reportsPage = await openReports(page)
  const categoryTitles = reportsPage.getByTestId('report-category-title')

  expect(await categoryTitles.count()).toBeGreaterThan(1)
  const firstCard = categoryCard(categoryTitles.first())
  await firstCard.locator('.mdi-arrow-expand').click()

  await expect(categoryTitles.first()).toBeVisible()
  await expect(categoryTitles.nth(1)).toBeHidden()

  await firstCard.locator('.mdi-arrow-collapse').click()
  await expect(categoryTitles.nth(1)).toBeVisible()
})

test('Report options expose type icons and description containers', async ({ page }) => {
  const reportsPage = await openReports(page)
  const firstReport = reportsPage.getByTestId('report-option').first()

  await expect(firstReport.locator('.v-icon').first()).toBeVisible()
  await expect(firstReport.locator('.v-list-item__subtitle')).toBeVisible()
})

test('A discovered report detail route can be opened directly', async ({ page }) => {
  await openFirstReport(page)
  const detailPath = new URL(page.url()).pathname
  expect(detailPath).toMatch(/\/console\/reports\/[^/]+\/[^/]+$/)

  await openReports(page)
  await pushSpaPath(page, detailPath)
  await waitForReportDetails(page)
  await expect(page).toHaveURL(new RegExp(`${detailPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[?#])`))
})

test('A category-only route redirects to its first report', async ({ page }) => {
  await openFirstReport(page)
  const match = new URL(page.url()).pathname.match(/^(\/console\/reports\/[^/]+)\/[^/]+$/)
  expect(match, 'Expected a route-per-report URL after selecting a catalog report').not.toBeNull()

  await openReports(page)
  await pushSpaPath(page, match![1])
  await waitForReportDetails(page)
  await expect(page).toHaveURL(new RegExp(`${match![1]}/[^/?#]+(?:$|[?#])`))
})

test('An unknown category route returns to the Reports catalog', async ({ page }) => {
  await openReports(page)
  await pushSpaPath(page, '/console/reports/__playwright_missing_category__')

  await expect(page.getByTestId('reports-page')).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page).toHaveURL(/reports(?:$|[?#])/, { timeout: uiReadyTimeout })
})

test('An unknown report route shows Page Not Found', async ({ page }) => {
  await openReports(page)
  await pushSpaPath(page, '/console/reports/__playwright_missing_category__/__playwright_missing_report__')

  await expect(page.getByRole('heading', { name: /^page not found$/i })).toBeVisible({ timeout: uiReadyTimeout })
})

test('Browser back and forward navigate between catalog and report details', async ({ page }) => {
  await openFirstReport(page)

  await page.goBack()
  await expect(page.getByTestId('reports-page')).toBeVisible({ timeout: uiReadyTimeout })

  await page.goForward()
  await waitForReportDetails(page)
})

test('Admin catalog and report details expose administrative actions', async ({ page }) => {
  const reportsPage = await openReports(page)
  await expect(reportsPage.getByRole('button', { name: /add\/import/i })).toBeVisible()
  await expect(reportsPage.getByRole('button', { name: /^export$/i })).toBeVisible()

  await openFirstReport(page)
  await expect(page.getByRole('button', { name: /^settings$/i })).toBeVisible({ timeout: uiReadyTimeout })
})

test('Manual Refresh requests fresh report data', async ({ page }) => {
  await openFirstReportWithDateRange(page)
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })

  const reportRequest = page.waitForRequest(isReportDataRequest, { timeout: uiReadyTimeout })
  await page.locator('button').filter({ has: page.locator('.mdi-refresh') }).first().click()
  await reportRequest
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })
})

test('Auto Refresh can be enabled and disabled', async ({ page }) => {
  await openFirstReportWithDateRange(page)
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })

  const autoRefresh = page.getByLabel(/auto refresh.*5 sec/i)
  const reportRequest = page.waitForRequest(isReportDataRequest, { timeout: uiReadyTimeout })
  await setVuetifyCheckbox(autoRefresh, true)
  await reportRequest

  await setVuetifyCheckbox(autoRefresh, false)
})

const timePresets = [
  { id: 'last_1h', label: '1 Hour ago' },
  { id: 'last_6h', label: '6 Hours ago' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
]

for (const preset of timePresets) {
  test(`Time range preset ${preset.label} is applied`, async ({ page }) => {
    const rangeField = await openFirstReportWithDateRange(page)
    await rangeField.click()
    await page.getByTestId(`preset-${preset.id}`).click()

    await expect(rangeField).toHaveValue(preset.label)
  })
}

test('Cancelling a custom range displays the restored start as an explicit Since value', async ({ page }) => {
  const rangeField = await openFirstReportWithDateRange(page)
  await rangeField.click()
  await page.getByTestId('preset-today').click()
  await expect(rangeField).toHaveValue('Today')

  await rangeField.click()
  await page.getByTestId('preset-time-range').click()
  await setVuetifyCheckbox(page.getByLabel(/^now$/i), false)
  await page.getByTestId('btn-cancel-range').click()

  await expect(rangeField).toHaveValue(/^Since: .+/)
})

test('A valid custom range can be applied with an explicit end time', async ({ page }) => {
  const rangeField = await openFirstReportWithDateRange(page)
  await rangeField.click()
  await page.getByTestId('preset-time-range').click()
  await setVuetifyCheckbox(page.getByLabel(/^now$/i), false)
  await page.getByTestId('btn-apply-range').click()

  await expect(rangeField).toHaveValue(/➔/)
})

test('Applied custom ranges appear in history and history can be cleared', async ({ page }) => {
  const rangeField = await openFirstReportWithDateRange(page)
  await rangeField.click()
  await page.getByTestId('preset-time-range').click()
  await setVuetifyCheckbox(page.getByLabel(/^now$/i), false)
  await page.getByTestId('btn-apply-range').click()

  await rangeField.click()
  const history = page.getByTestId('preset-history')
  await expect(history).toBeVisible()
  await history.hover()
  await page.getByText(/^clear history$/i).click()

  await rangeField.click()
  await expect(page.getByTestId('preset-history')).toHaveCount(0)
})

test('Quick global-condition Add is disabled until required fields are supplied', async ({ page }) => {
  const reportsPage = await openReports(page)
  await reportsPage.getByRole('button', { name: /^add condition$/i }).click()

  const conditionMenu = page.locator('.v-menu__content:visible').last()
  await expect(conditionMenu.getByText(/^add condition$/i)).toBeVisible()
  await expect(conditionMenu.getByRole('button', { name: /^add$/i })).toBeDisabled()
})

test('A quick global condition can be added and cleared', async ({ page }) => {
  const reportsPage = await openReports(page)
  let conditionAdded = false

  try {
    await reportsPage.getByRole('button', { name: /^add condition$/i }).click()
    const conditionMenu = page.locator('.v-menu__content:visible').filter({ hasText: /^Add Condition/ }).last()

    const column = conditionMenu.getByLabel(/^column$/i)
    await column.fill('username')
    await page.getByRole('option', { name: /^username$/i }).click()
    await conditionMenu.getByLabel(/^value$/i).fill('__playwright_no_matching_user__')

    const add = conditionMenu.getByRole('button', { name: /^add$/i })
    await expect(add).toBeEnabled()
    await add.click()
    conditionAdded = true

    await expect(reportsPage.getByRole('button', { name: /conditions \(1\)/i })).toBeVisible()
  } finally {
    if (conditionAdded) {
      await reportsPage.getByRole('button', { name: /conditions \(1\)/i }).click()
      await page.locator('.v-menu__content:visible').last().getByRole('button', { name: /^clear all$/i }).click()
      await expect(reportsPage.getByRole('button', { name: /^add condition$/i })).toBeVisible()
    }
  }
})

test('Advanced Global Conditions can be opened and cancelled without applying changes', async ({ page }) => {
  const reportsPage = await openReports(page)
  await reportsPage.getByRole('button', { name: /^add condition$/i }).click()

  const conditionMenu = page.locator('.v-menu__content:visible').last()
  await conditionMenu.getByText(/more conditions/i).last().click()

  const dialog = page.locator('.v-dialog:visible').filter({ hasText: /Global Conditions/i })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.v-card__title')).toContainText('Global Conditions')
  await dialog.getByRole('button', { name: /^cancel$/i }).click()
  await expect(dialog).toBeHidden()
  await expect(reportsPage.getByRole('button', { name: /^add condition$/i })).toBeVisible()
})
