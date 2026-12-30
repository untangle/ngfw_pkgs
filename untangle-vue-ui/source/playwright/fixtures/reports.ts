import { expect, type Locator, type Page, type Request } from '@playwright/test'

export const uiReadyTimeout = 60_000

export async function pushSpaPath(page: Page, path: string) {
  if (page.url() === 'about:blank') await page.goto('', { waitUntil: 'commit' })
  await page.evaluate(route => {
    window.history.pushState({}, '', route)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

export async function openReports(page: Page) {
  await page.goto('', { waitUntil: 'commit' })
  await pushSpaPath(page, '/console/reports')

  await expect(page).toHaveURL(/reports(?:$|[?#])/, { timeout: 30_000 })
  await expect(page.getByRole('heading', { name: /^reports$/i })).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page.locator('.v-overlay--active')).toHaveCount(0, { timeout: uiReadyTimeout })

  const reportsPage = page.getByTestId('reports-page')
  await expect(reportsPage).toBeVisible({ timeout: uiReadyTimeout })
  return reportsPage
}

export function backToReportsLabel(page: Page) {
  return page.getByText(/^back to reports$/i).first()
}

export async function waitForReportDetails(page: Page) {
  await expect(backToReportsLabel(page)).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page.locator('.v-overlay--active')).toHaveCount(0, { timeout: uiReadyTimeout })
}

export async function openFirstReport(page: Page) {
  const reportsPage = await openReports(page)
  const firstReport = reportsPage.getByTestId('report-option').first()

  await expect(firstReport).toBeVisible({ timeout: uiReadyTimeout })
  await expect(firstReport).toBeEnabled()
  await firstReport.click()
  await waitForReportDetails(page)
  return reportsPage
}

export async function returnToReports(page: Page) {
  const label = backToReportsLabel(page)
  await expect(label).toBeVisible({ timeout: uiReadyTimeout })
  await label.locator('..').getByRole('button').click()

  const reportsPage = page.getByTestId('reports-page')
  await expect(reportsPage).toBeVisible({ timeout: uiReadyTimeout })
  return reportsPage
}

export async function openFirstReportWithDateRange(page: Page) {
  let reportsPage = await openReports(page)
  const reportCount = await reportsPage.getByTestId('report-option').count()

  for (let index = 0; index < reportCount; index++) {
    const option = reportsPage.getByTestId('report-option').nth(index)
    if (!(await option.isEnabled())) continue

    await option.click()
    await waitForReportDetails(page)

    const rangeField = page.getByTestId('range-field')
    if (await rangeField.isVisible()) return rangeField

    reportsPage = await returnToReports(page)
  }

  throw new Error('No visible report with a date range was found on the Reports catalog')
}

export async function openFirstTextReport(page: Page) {
  const reportsPage = await openReports(page)
  const textReport = reportsPage
    .getByTestId('report-option')
    .filter({ has: page.locator('.mdi-format-align-left') })
    .first()

  await expect(textReport).toBeVisible({ timeout: uiReadyTimeout })
  await expect(textReport).toBeEnabled()
  await textReport.click()
  await waitForReportDetails(page)
}

export function requiredReportFixture(environmentName: string) {
  const title = process.env[environmentName]?.trim()
  if (!title) {
    throw new Error(
      `Set ${environmentName} to the exact title of a controlled report that has data for the selected time range.`,
    )
  }
  return title
}

export async function openNamedReport(page: Page, title: string) {
  const reportsPage = await openReports(page)
  const search = reportsPage.getByPlaceholder(/search reports/i)
  await search.fill(title)

  const matchingReport = reportsPage
    .getByTestId('report-option')
    .filter({ has: page.getByText(title, { exact: true }) })

  await expect(matchingReport).toHaveCount(1, { timeout: uiReadyTimeout })
  await expect(matchingReport).toBeEnabled()
  await matchingReport.click()
  await waitForReportDetails(page)
  await expect(page.locator('.v-card__title').getByText(title, { exact: true }).first()).toBeVisible({
    timeout: uiReadyTimeout,
  })
}

export async function waitForReportEditor(page: Page) {
  await expect(page).toHaveURL(/reports\/(?:create|edit\/[^/]+\/[^/]+)(?:$|[?#])/, { timeout: 30_000 })
  await expect(page.getByRole('button', { name: /^create new$/i })).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page.locator('.v-overlay--active')).toHaveCount(0, { timeout: uiReadyTimeout })
}

export async function openReportCreate(page: Page) {
  await openReports(page)
  await pushSpaPath(page, '/console/reports/create')
  await waitForReportEditor(page)
}

export async function expectReportTypeInEditor(page: Page, expectedType: string) {
  await page.getByRole('button', { name: /^settings$/i }).click()
  await waitForReportEditor(page)
  await expectSelectedFieldValue(page, /^report type$/i, expectedType)
}

export function selectedFieldValue(page: Page, label: RegExp) {
  const field = page.getByLabel(label).first()
  return field.locator('xpath=ancestor::div[contains(@class, "v-input")][1]').locator('.v-select__selection')
}

export async function expectSelectedFieldValue(page: Page, label: RegExp, expectedValue: string | RegExp) {
  await expect(selectedFieldValue(page, label)).toHaveText(expectedValue)
}

export async function selectFieldOption(page: Page, label: RegExp, option: string) {
  const field = page.getByLabel(label).first()
  await expect(field).toBeVisible()
  await field.click()

  const menu = page.locator('.v-menu__content:visible').last()
  await expect(menu).toBeVisible()
  await menu.getByRole('option', { name: option, exact: true }).click()
  await expectSelectedFieldValue(page, label, option)
}

export async function selectFirstFieldOption(page: Page, label: RegExp) {
  const field = page.getByLabel(label).first()
  await expect(field).toBeVisible()
  await field.click()

  const menu = page.locator('.v-menu__content:visible').last()
  const option = menu.locator('[role="option"]:not([aria-disabled="true"])').first()
  await expect(option).toBeVisible({ timeout: uiReadyTimeout })
  const optionText = (await option.innerText()).trim()
  await option.click()
  await expectSelectedFieldValue(page, label, optionText)
  return optionText
}

export async function selectFieldOptionMatching(page: Page, label: RegExp, option: RegExp) {
  const field = page.getByLabel(label).first()
  await expect(field).toBeVisible()
  await field.click()

  const menu = page.locator('.v-menu__content:visible').last()
  const matchingOption = menu.getByRole('option').filter({ hasText: option }).first()
  await expect(matchingOption).toBeVisible({ timeout: uiReadyTimeout })
  await matchingOption.click()
  await expectSelectedFieldValue(page, label, option)
}

export async function expectFieldError(page: Page, label: RegExp, message: string | RegExp) {
  const field = page.getByLabel(label).first()
  const input = field.locator('xpath=ancestor::div[contains(@class, "v-input")][1]')
  const errorTooltip = input.getByTestId('field-error-tooltip')

  await expect(errorTooltip).toBeVisible()
  await errorTooltip.hover()
  await expect(page.locator('.v-tooltip__content:visible [data-testid="field-error-text"]').last()).toContainText(message)
}

export function uniqueReportTitle(type: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return `pw-ngfw16122-${type.toLowerCase().replace(/_/g, '-')}-${suffix}`
}

export async function createCopyFromCurrentReport(page: Page, title: string, expectedType: string) {
  await page.getByRole('button', { name: /^settings$/i }).click()
  await waitForReportEditor(page)
  await expectSelectedFieldValue(page, /^report type$/i, expectedType)

  await page.getByLabel(/^title$/i).fill(title)
  await page.getByRole('button', { name: /^create new$/i }).click()
  await waitForReportDetails(page)
  await expect(page.locator('.v-card__title').getByText(title, { exact: true }).first()).toBeVisible({
    timeout: uiReadyTimeout,
  })
}

export function reportDeleteConfirmation(page: Page) {
  return page.getByRole('dialog').filter({
    hasText: /deleting this report will also remove dashboard widgets containing this report/i,
  })
}

export async function assertReportInCatalog(page: Page, title: string) {
  const reportsPage = await openReports(page)
  await reportsPage.getByPlaceholder(/search reports/i).fill(title)
  const option = reportsPage
    .getByTestId('report-option')
    .filter({ has: page.getByText(title, { exact: true }) })
  await expect(option).toHaveCount(1, { timeout: uiReadyTimeout })
  return option
}

export async function cleanupOwnedReport(page: Page, title: string) {
  const reportsPage = await openReports(page)
  await reportsPage.getByPlaceholder(/search reports/i).fill(title)
  const option = reportsPage
    .getByTestId('report-option')
    .filter({ has: page.getByText(title, { exact: true }) })

  const count = await option.count()
  if (count === 0) return

  expect(count, `Expected exactly one owned report named ${title} during cleanup`).toBe(1)
  await option.click()
  await waitForReportDetails(page)
  await page.getByRole('button', { name: /^settings$/i }).click()
  await waitForReportEditor(page)

  await page.getByRole('button', { name: /^delete$/i }).click()
  const confirmation = reportDeleteConfirmation(page)
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: /^yes$/i }).click()

  const catalog = page.getByTestId('reports-page')
  await expect(catalog).toBeVisible({ timeout: uiReadyTimeout })
  await catalog.getByPlaceholder(/search reports/i).fill(title)
  await expect(catalog.getByTestId('report-option')).toHaveCount(0)
}

export function isReportDataRequest(request: Request) {
  const body = request.postData() || ''
  return request.method() === 'POST' && request.url().includes('/JSON-RPC') && body.includes('getDataForReportEntryV2')
}

export function categoryCard(categoryTitle: Locator) {
  // The category has no card-level test id, so scope from its intentional title test id to the owning card.
  return categoryTitle.locator('xpath=ancestor::div[contains(@class, "v-card")][1]')
}
