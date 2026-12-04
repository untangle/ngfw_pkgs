import { test, expect, type Page, type Request } from '@playwright/test'
import {
  expectReportTypeInEditor,
  openNamedReport,
  requiredReportFixture,
  uiReadyTimeout,
} from '../../fixtures/reports'

test.describe.configure({ timeout: 120_000 })

async function expectRenderedChart(page: Page) {
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })
  await expect(page.locator('.highcharts-container').first()).toBeVisible({ timeout: uiReadyTimeout })
  await expect(page.locator('.highcharts-point').first()).toBeVisible({ timeout: uiReadyTimeout })
}

function isAnyReportDataRequest(request: Request) {
  return (
    request.method() === 'POST' &&
    request.url().includes('/JSON-RPC') &&
    (request.postData() || '').includes('getDataForReportEntry')
  )
}

async function applyPreset(page: Page, presetId: string, expectedLabel: string) {
  const response = page.waitForResponse(item => isAnyReportDataRequest(item.request()), { timeout: uiReadyTimeout })
  await page.getByTestId(`preset-${presetId}`).click()
  await response
  await expect(page.getByTestId('range-field')).toHaveValue(expectedLabel)
}

async function useControlledFixtureRange(page: Page) {
  const rangeField = page.getByTestId('range-field')
  if ((await rangeField.inputValue()) === 'This Week') {
    await rangeField.click()
    await applyPreset(page, 'today', 'Today')
  }

  await rangeField.click()
  await applyPreset(page, 'this_week', 'This Week')

  const refreshResponse = page.waitForResponse(item => isAnyReportDataRequest(item.request()), {
    timeout: uiReadyTimeout,
  })
  await page.locator('.v-card__title button').filter({ has: page.locator('.mdi-refresh') }).first().click()
  await refreshResponse
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })
}

async function openControlledReport(page: Page, title: string) {
  const initialResponse = page.waitForResponse(item => isAnyReportDataRequest(item.request()), {
    timeout: uiReadyTimeout,
  })
  await openNamedReport(page, title)
  await initialResponse
  await useControlledFixtureRange(page)
}

test('PIE_GRAPH report renders chart data', async ({ page }) => {
  await openControlledReport(page, requiredReportFixture('NGFW_REPORT_PIE_GRAPH'))
  await expectRenderedChart(page)
  await expectReportTypeInEditor(page, 'Pie Graph')
})

test('TIME_GRAPH report renders time-series data', async ({ page }) => {
  await openControlledReport(page, requiredReportFixture('NGFW_REPORT_TIME_GRAPH'))
  await expectRenderedChart(page)
  await expectReportTypeInEditor(page, 'Time Graph')
})

test('TIME_GRAPH_DYNAMIC report renders dynamic time-series data', async ({ page }) => {
  await openControlledReport(page, requiredReportFixture('NGFW_REPORT_TIME_GRAPH_DYNAMIC'))
  await expectRenderedChart(page)
  await expectReportTypeInEditor(page, 'Time Graph Dynamic')
})

test('EVENT_LIST report renders columns, event rows, and row details', async ({ page }) => {
  await openControlledReport(page, requiredReportFixture('NGFW_REPORT_EVENT_LIST'))
  await expect(page.locator('.v-progress-circular:visible')).toHaveCount(0, { timeout: uiReadyTimeout })

  const grid = page.locator('.u-grid:visible').first()
  const headers = grid.getByRole('columnheader')
  const firstRow = grid.locator('.ag-center-cols-container .ag-row').first()

  await expect(grid).toBeVisible({ timeout: uiReadyTimeout })
  await expect(headers.first()).toBeVisible({ timeout: uiReadyTimeout })
  expect(await headers.count()).toBeGreaterThan(0)
  await expect(firstRow).toBeVisible({ timeout: uiReadyTimeout })

  await firstRow.click()
  await expect(page.locator('.v-treeview:visible')).toBeVisible()
  await expect(page.locator('.v-treeview:visible .v-treeview-node__label').first()).toBeVisible()

  await expectReportTypeInEditor(page, 'Event List')
})
