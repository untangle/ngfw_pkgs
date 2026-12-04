import { test, expect, type Page } from '@playwright/test'
import {
  expectFieldError,
  expectSelectedFieldValue,
  openNamedReport,
  openReportCreate,
  openReports,
  pushSpaPath,
  selectFieldOption,
  selectFirstFieldOption,
  uiReadyTimeout,
  waitForReportEditor,
} from '../../fixtures/reports'

test.describe.configure({ timeout: 120_000 })

async function attemptCreate(page: Page) {
  await page.getByRole('button', { name: /^create new$/i }).click()
  await expect(page).toHaveURL(/reports\/create(?:$|[?#])/, { timeout: uiReadyTimeout })
}

test('Report editor exposes its tab structure and an initially unconfigured preview', async ({ page }) => {
  await openReportCreate(page)

  for (const tab of ['General Settings', 'Data Source', 'Data Columns', 'SQL Conditions']) {
    await expect(page.getByRole('tab', { name: tab, exact: true })).toBeVisible()
  }

  await expect(page.locator('.report-preview-panel')).toBeVisible()
  await expect(page.getByText('Configure report settings to see a preview', { exact: true })).toBeVisible()
  await expectSelectedFieldValue(page, /^report type$/i, 'Text')
  await expect(page.getByRole('button', { name: /^create new$/i })).toBeDisabled()

  await selectFieldOption(page, /^report type$/i, 'Event List')
  await expect(page.getByRole('tab', { name: 'Data Columns', exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Data Source', exact: true })).toBeVisible()
})

test('Common editor validation rejects a duplicate title and missing required fields', async ({ page }) => {
  const reportsPage = await openReports(page)
  const firstReport = reportsPage.getByTestId('report-option').first()
  await expect(firstReport).toBeVisible({ timeout: uiReadyTimeout })
  const existingTitle = (await firstReport.locator('.v-list-item__title').innerText()).trim()

  await pushSpaPath(page, '/console/reports/create')
  await waitForReportEditor(page)
  await page.getByLabel(/^title$/i).fill(existingTitle)
  await attemptCreate(page)

  await expectFieldError(page, /^title$/i, 'Title must be unique')
  await expectFieldError(page, /^category$/i, 'This field is required')
  await expectSelectedFieldValue(page, /^report type$/i, 'Text')

  await page.getByRole('tab', { name: 'Data Source', exact: true }).click()
  await expectFieldError(page, /^data table$/i, 'This field is required')
})

test('TEXT validation requires a text string and a nonblank data column', async ({ page }) => {
  await openReportCreate(page)
  await page.getByLabel(/^description$/i).fill('Playwright validation only')
  await attemptCreate(page)

  await expectFieldError(page, /^text string$/i, 'This field is required')
  const dataColumnsTab = page.getByRole('tab', { name: 'Data Columns', exact: true })
  await expect(dataColumnsTab.locator('.mdi-alert')).toBeVisible()
  await dataColumnsTab.click()
  await expect(page.getByText('Text Columns are required for the report!', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /^add$/i }).click()
  await expect(page.locator('.caption.error--text:visible')).toContainText('This field is required')
})

test('PIE_GRAPH validation requires all pie and common graph settings', async ({ page }) => {
  await openReportCreate(page)
  await selectFieldOption(page, /^report type$/i, 'Pie Graph')
  await attemptCreate(page)

  await expectFieldError(page, /^group column$/i, 'This field is required')
  await expectFieldError(page, /^sum column$/i, 'This field is required')
  await expectFieldError(page, /^graph style$/i, 'This field is required')
  await expectFieldError(page, /^order by column$/i, 'This field is required')
  await expectFieldError(page, /^units$/i, 'This field is required')
  await expect(page.getByRole('tab', { name: 'Data Columns', exact: true })).toHaveCount(0)
})

test('TIME_GRAPH validation requires time graph settings and a data column', async ({ page }) => {
  await openReportCreate(page)
  await selectFieldOption(page, /^report type$/i, 'Time Graph')
  await attemptCreate(page)

  await expectFieldError(page, /^graph style$/i, 'This field is required')
  await expectFieldError(page, /^time data interval$/i, 'This field is required')
  await expectSelectedFieldValue(page, /^approximation$/i, 'Sum (default)')
  await expectFieldError(page, /^units$/i, 'This field is required')

  const dataColumnsTab = page.getByRole('tab', { name: 'Data Columns', exact: true })
  await expect(dataColumnsTab.locator('.mdi-alert')).toBeVisible()
  await dataColumnsTab.click()
  await expect(page.getByText('Time Data Columns are required for the graph!', { exact: true })).toBeVisible()
})

test('TIME_GRAPH_DYNAMIC validation requires dynamic and shared time graph settings', async ({ page }) => {
  await openReportCreate(page)
  await selectFieldOption(page, /^report type$/i, 'Time Graph Dynamic')
  const dynamicLimit = page.getByLabel(/^dynamic limit$/i)
  await expect(dynamicLimit).toHaveValue('0')
  await dynamicLimit.fill('')
  await attemptCreate(page)

  await expectFieldError(page, /^dynamic column$/i, 'This field is required')
  await expectFieldError(page, /^dynamic value$/i, 'This field is required')
  await expectFieldError(page, /^dynamic limit$/i, 'This field is required')
  await expectFieldError(page, /^aggregation function$/i, 'This field is required')
  await expectFieldError(page, /^graph style$/i, 'This field is required')
  await expectFieldError(page, /^time data interval$/i, 'This field is required')
  await expectSelectedFieldValue(page, /^approximation$/i, 'Sum (default)')
  await expectFieldError(page, /^units$/i, 'This field is required')
  await expect(page.getByRole('tab', { name: 'Data Columns', exact: true })).toHaveCount(0)
})

for (const value of ['0', '-1', '1.5', '999999999']) {
  test(`Dynamic Limit currently accepts ${value} without a bounds error`, async ({ page }) => {
    await openReportCreate(page)
    await selectFieldOption(page, /^report type$/i, 'Time Graph Dynamic')
    const dynamicLimit = page.getByLabel(/^dynamic limit$/i)
    await dynamicLimit.fill(value)
    await attemptCreate(page)

    await expect(dynamicLimit).toHaveValue(value)
    const input = dynamicLimit.locator('xpath=ancestor::div[contains(@class, "v-input")][1]')
    await expect(input.getByTestId('field-error-tooltip')).toHaveCount(0)
  })
}

test('EVENT_LIST without default columns keeps preview gated but has no column validation error', async ({ page }) => {
  await openReportCreate(page)
  await selectFieldOption(page, /^report type$/i, 'Event List')
  await page.getByRole('tab', { name: 'Data Source', exact: true }).click()
  await selectFirstFieldOption(page, /^data table$/i)

  const sourceGrid = page.locator('#data-source-columns')
  await expect(sourceGrid.locator('.ag-center-cols-container .ag-row').first()).toBeVisible({
    timeout: uiReadyTimeout,
  })
  await expect(sourceGrid.locator('.ag-row-selected')).toHaveCount(0)
  await expect(page.getByText('Configure report settings to see a preview', { exact: true })).toBeVisible()

  await attemptCreate(page)
  const dataSourceTab = page.getByRole('tab', { name: 'Data Source', exact: true })
  await expect(dataSourceTab.locator('.mdi-alert')).toHaveCount(0)
})

test('SQL condition with an empty value has no client-side tab validation', async ({ page }) => {
  await openReportCreate(page)
  await page.getByRole('tab', { name: 'Data Source', exact: true }).click()
  await selectFirstFieldOption(page, /^data table$/i)
  await page.getByRole('tab', { name: 'SQL Conditions', exact: true }).click()
  await selectFirstFieldOption(page, /^select column$/i)
  await page.getByRole('button', { name: /^add$/i }).click()

  const conditionsGrid = page.locator('#sql-conditions')
  const conditionRow = conditionsGrid.locator('.ag-center-cols-container .ag-row').first()
  await expect(conditionRow).toBeVisible({ timeout: uiReadyTimeout })
  await expect(conditionRow.locator('[col-id="value"]')).toHaveText('')

  await attemptCreate(page)
  const sqlTab = page.getByRole('tab', { name: 'SQL Conditions', exact: true })
  await expect(sqlTab.locator('.mdi-alert')).toHaveCount(0)
})

test('Switching report types updates conditional fields and Data Columns visibility', async ({ page }) => {
  await openReportCreate(page)
  const dataColumnsTab = () => page.getByRole('tab', { name: 'Data Columns', exact: true })

  await page.getByLabel(/^text string$/i).fill('Preserved text value: {0}')
  await expect(dataColumnsTab()).toBeVisible()

  await selectFieldOption(page, /^report type$/i, 'Pie Graph')
  await expect(page.getByText('Pie Graph Settings', { exact: true })).toBeVisible()
  await expect(page.getByLabel(/^text string$/i)).toHaveCount(0)
  await expect(dataColumnsTab()).toHaveCount(0)

  await selectFieldOption(page, /^report type$/i, 'Time Graph')
  await expect(page.getByText('Time Graph Settings', { exact: true })).toBeVisible()
  await expect(dataColumnsTab()).toBeVisible()

  await selectFieldOption(page, /^report type$/i, 'Time Graph Dynamic')
  await expect(page.getByText('Dynamic Settings', { exact: true })).toBeVisible()
  await expect(page.getByText('Time Graph Settings', { exact: true })).toBeVisible()
  await expect(dataColumnsTab()).toHaveCount(0)

  await selectFieldOption(page, /^report type$/i, 'Event List')
  await expect(page.getByText('Dynamic Settings', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Time Graph Settings', { exact: true })).toHaveCount(0)
  await expect(dataColumnsTab()).toHaveCount(0)

  await selectFieldOption(page, /^report type$/i, 'Text')
  await expect(page.getByLabel(/^text string$/i)).toHaveValue('Preserved text value: {0}')
  await expect(dataColumnsTab()).toBeVisible()
})

test('Configured report preview can collapse, restore, maximize, and close with Escape', async ({ page }) => {
  const title = process.env.NGFW_REPORT_TEXT?.trim()
  if (!title) throw new Error('Set NGFW_REPORT_TEXT to the exact title of a controlled TEXT report with data.')

  await openNamedReport(page, title)
  await page.getByRole('button', { name: /^settings$/i }).click()
  await waitForReportEditor(page)
  await expectSelectedFieldValue(page, /^report type$/i, 'Text')

  const panel = page.locator('.report-preview-panel')
  const content = panel.locator('.report-text-content')
  await expect(content).toBeVisible({ timeout: uiReadyTimeout })

  await panel.locator('button').filter({ has: page.locator('.mdi-eye-off-outline') }).click()
  await expect(content).toBeHidden()
  await panel.locator('button').filter({ has: page.locator('.mdi-eye-outline') }).click()
  await expect(content).toBeVisible({ timeout: uiReadyTimeout })

  await panel.locator('button').filter({ has: page.locator('.mdi-arrow-expand') }).click()
  await expect(panel).toHaveAttribute('role', 'dialog')
  await page.keyboard.press('Escape')
  await expect(panel).not.toHaveAttribute('role', 'dialog')
})
