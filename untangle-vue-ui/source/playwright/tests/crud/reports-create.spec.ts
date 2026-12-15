import { test, expect, type Page } from '@playwright/test'
import {
  assertReportInCatalog,
  cleanupOwnedReport,
  createCopyFromCurrentReport,
  expectSelectedFieldValue,
  openNamedReport,
  openReports,
  reportDeleteConfirmation,
  requiredReportFixture,
  selectFieldOptionMatching,
  selectedFieldValue,
  uiReadyTimeout,
  uniqueReportTitle,
  waitForReportDetails,
  waitForReportEditor,
} from '../../fixtures/reports'

test.describe.configure({ timeout: 180_000 })

type CreateScenario = {
  type: string
  displayType: string
  environmentName: string
}

const createScenarios: CreateScenario[] = [
  { type: 'TEXT', displayType: 'Text', environmentName: 'NGFW_REPORT_TEXT' },
  { type: 'PIE_GRAPH', displayType: 'Pie Graph', environmentName: 'NGFW_REPORT_PIE_GRAPH' },
  { type: 'TIME_GRAPH', displayType: 'Time Graph', environmentName: 'NGFW_REPORT_TIME_GRAPH' },
  {
    type: 'TIME_GRAPH_DYNAMIC',
    displayType: 'Time Graph Dynamic',
    environmentName: 'NGFW_REPORT_TIME_GRAPH_DYNAMIC',
  },
  { type: 'EVENT_LIST', displayType: 'Event List', environmentName: 'NGFW_REPORT_EVENT_LIST' },
]

async function expectCreatedReportOutput(page: Page, type: string, title: string) {
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })

  if (type === 'TEXT') {
    await expect(page.locator('.report-text-content')).toBeVisible({ timeout: uiReadyTimeout })
    return
  }

  if (type === 'EVENT_LIST') {
    const grid = page.locator('.u-grid:visible').first()
    await expect(grid).toBeVisible({ timeout: uiReadyTimeout })
    await expect(grid.getByRole('columnheader').first()).toBeVisible({ timeout: uiReadyTimeout })
    return
  }

  const reportTitle = page.locator('.v-card__title').getByText(title, { exact: true }).first()
  const reportCard = reportTitle.locator('xpath=ancestor::div[contains(@class, "v-card")][1]')
  await expect(reportCard).toBeVisible({ timeout: uiReadyTimeout })

  const outputCandidates = [page.locator('.highcharts-container'), page.getByText(/no data available/i)]

  // Route transitions retain hidden report views, so check every mutually exclusive output candidate.
  await expect
    .poll(async () => {
      for (const candidates of outputCandidates) {
        for (let index = 0; index < (await candidates.count()); index++) {
          if (await candidates.nth(index).isVisible()) return true
        }
      }
      return false
    }, { timeout: uiReadyTimeout })
    .toBe(true)
}

for (const scenario of createScenarios) {
  test(`Create ${scenario.type} report, verify durable read-back, and clean it up`, async ({ page }) => {
    const sourceTitle = requiredReportFixture(scenario.environmentName)
    const ownedTitle = uniqueReportTitle(scenario.type)
    let createAttempted = false

    try {
      await openNamedReport(page, sourceTitle)
      createAttempted = true
      await createCopyFromCurrentReport(page, ownedTitle, scenario.displayType)
      await expectCreatedReportOutput(page, scenario.type, ownedTitle)

      const catalogOption = await assertReportInCatalog(page, ownedTitle)
      await expect(catalogOption).toBeVisible()
    } finally {
      if (createAttempted) await cleanupOwnedReport(page, ownedTitle)
    }
  })
}

test('Update owned report changes its durable catalog identity', async ({ page }) => {
  const sourceTitle = requiredReportFixture('NGFW_REPORT_TEXT')
  const originalTitle = uniqueReportTitle('UPDATE-SOURCE')
  const updatedTitle = uniqueReportTitle('UPDATE-RESULT')
  let createAttempted = false

  try {
    await openNamedReport(page, sourceTitle)
    createAttempted = true
    await createCopyFromCurrentReport(page, originalTitle, 'Text')

    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await page.getByLabel(/^title$/i).fill(updatedTitle)
    await page.getByLabel(/^description$/i).fill('Updated by NGFW Reports Playwright')
    await page.getByRole('button', { name: /^update$/i }).click()
    await waitForReportDetails(page)
    await expect(page.locator('.v-card__title').getByText(updatedTitle, { exact: true }).first()).toBeVisible()

    const updatedOption = await assertReportInCatalog(page, updatedTitle)
    await expect(updatedOption).toBeVisible()

    const reportsPage = await openReports(page)
    await reportsPage.getByPlaceholder(/search reports/i).fill(originalTitle)
    await expect(reportsPage.getByTestId('report-option')).toHaveCount(0)
  } finally {
    if (createAttempted) {
      await cleanupOwnedReport(page, originalTitle)
      await cleanupOwnedReport(page, updatedTitle)
    }
  }
})

test('Create New copies an owned report without changing the source', async ({ page }) => {
  const fixtureTitle = requiredReportFixture('NGFW_REPORT_TEXT')
  const sourceTitle = uniqueReportTitle('COPY-SOURCE')
  const copiedTitle = uniqueReportTitle('COPY-RESULT')
  let createAttempted = false

  try {
    await openNamedReport(page, fixtureTitle)
    createAttempted = true
    await createCopyFromCurrentReport(page, sourceTitle, 'Text')
    await createCopyFromCurrentReport(page, copiedTitle, 'Text')

    await expect(await assertReportInCatalog(page, sourceTitle)).toBeVisible()
    await expect(await assertReportInCatalog(page, copiedTitle)).toBeVisible()
  } finally {
    if (createAttempted) {
      await cleanupOwnedReport(page, copiedTitle)
      await cleanupOwnedReport(page, sourceTitle)
    }
  }
})

test('Delete confirmation keeps an owned report on No and removes it on Yes', async ({ page }) => {
  const fixtureTitle = requiredReportFixture('NGFW_REPORT_TEXT')
  const ownedTitle = uniqueReportTitle('DELETE')
  let createAttempted = false

  try {
    await openNamedReport(page, fixtureTitle)
    createAttempted = true
    await createCopyFromCurrentReport(page, ownedTitle, 'Text')

    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await page.getByRole('button', { name: /^delete$/i }).click()
    let confirmation = reportDeleteConfirmation(page)
    await expect(confirmation).toBeVisible()
    await confirmation.getByRole('button', { name: /^no$/i }).click()
    await expect(confirmation).toBeHidden()
    await expect(await assertReportInCatalog(page, ownedTitle)).toBeVisible()

    await openNamedReport(page, ownedTitle)
    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await page.getByRole('button', { name: /^delete$/i }).click()
    confirmation = reportDeleteConfirmation(page)
    await expect(confirmation).toBeVisible()
    await confirmation.getByRole('button', { name: /^yes$/i }).click()

    const reportsPage = page.getByTestId('reports-page')
    await expect(reportsPage).toBeVisible({ timeout: uiReadyTimeout })
    await reportsPage.getByPlaceholder(/search reports/i).fill(ownedTitle)
    await expect(reportsPage.getByTestId('report-option')).toHaveCount(0)
  } finally {
    if (createAttempted) await cleanupOwnedReport(page, ownedTitle)
  }
})

test('SQL condition persists after updating and reopening an owned report', async ({ page }) => {
  const fixtureTitle = requiredReportFixture('NGFW_REPORT_TEXT')
  const conditionColumn = process.env.NGFW_REPORT_SQL_COLUMN?.trim()
  const conditionValue = process.env.NGFW_REPORT_SQL_VALUE?.trim()
  if (!conditionColumn || !conditionValue) {
    throw new Error('Set NGFW_REPORT_SQL_COLUMN and NGFW_REPORT_SQL_VALUE to a valid condition for NGFW_REPORT_TEXT.')
  }

  const ownedTitle = uniqueReportTitle('SQL-CONDITION')
  let createAttempted = false

  try {
    await openNamedReport(page, fixtureTitle)
    createAttempted = true
    await createCopyFromCurrentReport(page, ownedTitle, 'Text')

    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await page.getByRole('tab', { name: 'SQL Conditions', exact: true }).click()
    const escapedColumn = conditionColumn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await selectFieldOptionMatching(page, /^select column$/i, new RegExp(`\\[${escapedColumn}\\]$`))
    await page.getByRole('button', { name: /^add$/i }).click()

    const grid = page.locator('#sql-conditions')
    const addedRow = grid.locator('.ag-center-cols-container .ag-row').last()
    const valueCell = addedRow.locator('[col-id="value"]')
    await valueCell.click()
    const editor = valueCell.locator('input')
    await expect(editor).toBeVisible()
    await editor.fill(conditionValue)
    await editor.press('Enter')
    await expect(valueCell).toHaveText(conditionValue)

    await page.getByRole('button', { name: /^update$/i }).click()
    await waitForReportDetails(page)
    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await page.getByRole('tab', { name: 'SQL Conditions', exact: true }).click()

    const persistedRow = page.locator('#sql-conditions .ag-center-cols-container .ag-row').last()
    await expect(persistedRow.locator('[col-id="columnId"]')).toHaveText(conditionColumn)
    await expect(persistedRow.locator('[col-id="operator"] .v-select__selection')).toHaveText('Equals')
    await expect(persistedRow.locator('[col-id="value"]')).toHaveText(conditionValue)
    await expect(persistedRow.locator('[col-id="autoFormatValue"] [aria-checked="true"]')).toBeVisible()
  } finally {
    if (createAttempted) await cleanupOwnedReport(page, ownedTitle)
  }
})

test('Append import adds one unique TEXT report and cleans it up', async ({ page }) => {
  const fixtureTitle = requiredReportFixture('NGFW_REPORT_TEXT')
  const importedTitle = uniqueReportTitle('IMPORT')
  let importAttempted = false

  try {
    await openNamedReport(page, fixtureTitle)
    await page.getByRole('button', { name: /^settings$/i }).click()
    await waitForReportEditor(page)
    await expectSelectedFieldValue(page, /^report type$/i, 'Text')

    const category = (await selectedFieldValue(page, /^category$/i).innerText()).trim()
    const textString = await page.getByLabel(/^text string$/i).inputValue()
    const displayOrder = Number(await page.getByLabel(/^display order$/i).inputValue()) || 0

    await page.getByRole('tab', { name: 'Data Source', exact: true }).click()
    const tableLabel = (await selectedFieldValue(page, /^data table$/i).innerText()).trim()
    const tableMatch = tableLabel.match(/\[([^\]]+)\]$/)
    expect(tableMatch, `Expected Data Table value to include its raw table ID: ${tableLabel}`).not.toBeNull()
    const table = tableMatch![1]
    await page.getByRole('tab', { name: 'Data Columns', exact: true }).click()
    const textColumns = (await page.locator('#data-columns .ag-center-cols-container .ag-row [col-id="value"]').allInnerTexts())
      .map(value => value.trim())
      .filter(Boolean)
    expect(textColumns.length).toBeGreaterThan(0)

    const report = {
      javaClass: 'com.untangle.app.reports.ReportEntry',
      uniqueId: `report-${importedTitle}`,
      enabled: true,
      readOnly: false,
      type: 'TEXT',
      title: importedTitle,
      category,
      description: 'Imported by NGFW Reports Playwright',
      displayOrder,
      textString,
      textColumns,
      table,
      conditions: null,
      pieGroupColumn: null,
      pieSumColumn: null,
      pieNumSlices: 10,
      pieStyle: null,
      orderByColumn: null,
      orderDesc: false,
      timeStyle: null,
      timeDataInterval: null,
      timeDataColumns: null,
      timeDataDynamicColumn: '',
      timeDataDynamicValue: '',
      timeDataDynamicLimit: 0,
      timeDataDynamicAggregationFunction: '',
      timeDataDynamicAllowNull: false,
      approximation: '',
      units: null,
      seriesRenderer: '',
      defaultColumns: null,
      colors: null,
    }

    const reportsPage = await openReports(page)
    await reportsPage.getByRole('button', { name: /add\/import/i }).click()
    await page.locator('.v-menu__content:visible').last().getByText(/^import$/i).click()

    const dialog = page.getByRole('dialog').last()
    await expect(dialog.getByText(/^import reports$/i)).toBeVisible()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: `${importedTitle}.json`,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(report)),
    })

    const importRow = dialog.locator('#import-reports-grid .ag-center-cols-container .ag-row').first()
    await expect(importRow).toBeVisible({ timeout: uiReadyTimeout })
    await dialog
      .locator('#import-reports-grid')
      .getByRole('checkbox', { name: /toggle row selection/i })
      .click()
    const importSelected = dialog.getByRole('button', { name: /^import selected$/i })
    await expect(importSelected).toBeEnabled()
    importAttempted = true
    await importSelected.click()

    await waitForReportDetails(page)
    await expect(page.locator('.v-card__title').getByText(importedTitle, { exact: true }).first()).toBeVisible()
    await expect(await assertReportInCatalog(page, importedTitle)).toBeVisible()
  } finally {
    if (importAttempted) await cleanupOwnedReport(page, importedTitle)
  }
})
