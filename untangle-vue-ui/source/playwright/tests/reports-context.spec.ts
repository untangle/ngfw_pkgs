import { test, expect, type Frame, type Page, type Request } from '@playwright/test'
import { requiredReportFixture, uiReadyTimeout } from '../fixtures/reports'

test.describe.configure({ timeout: 120_000 })

const reportsContextQuery = 'context=REPORTS'

function isReportsRpcRequest(request: Request) {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/reports/JSON-RPC'
}

function isAdminRpcRequest(request: Request) {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/admin/JSON-RPC'
}

function isReportDataRequest(request: Request) {
  return isReportsRpcRequest(request) && (request.postData() || '').includes('getDataForReportEntryV2')
}

async function openStandaloneReports(page: Page) {
  await page.goto('./', { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/reports\/(?:#\/?)?$/, { timeout: 30_000 })
  await expect(page.locator('#reports-iframe')).toBeVisible({ timeout: uiReadyTimeout })

  const iframeElement = await page.locator('#reports-iframe').elementHandle()
  const reportsFrame = await iframeElement?.contentFrame()
  if (!reportsFrame) throw new Error('The standalone Reports host did not attach its Vue iframe.')

  await expect
    .poll(() => reportsFrame.url(), { timeout: uiReadyTimeout })
    .toMatch(/\/console\/reports\?context=REPORTS$/)
  await expect(reportsFrame.getByRole('heading', { name: /^reports$/i })).toBeVisible({
    timeout: uiReadyTimeout,
  })
  await expect(reportsFrame.locator('.v-overlay--active')).toHaveCount(0, { timeout: uiReadyTimeout })

  const reportsPage = reportsFrame.getByTestId('reports-page')
  await expect(reportsPage).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportsPage.getByTestId('report-option').first()).toBeVisible({ timeout: uiReadyTimeout })
  return { reportsFrame, reportsPage }
}

async function standaloneFrame(page: Page) {
  await expect(page.locator('#reports-iframe')).toBeVisible({ timeout: uiReadyTimeout })
  const iframeElement = await page.locator('#reports-iframe').elementHandle()
  const frame = await iframeElement?.contentFrame()
  if (!frame) throw new Error('The standalone Reports host did not attach its Vue iframe.')
  return frame
}

async function openStandalonePath(page: Page, vuePath: string) {
  const standalonePath = vuePath.replace(/^\/reports\/?/, '')
  await page.goto(`./#/${standalonePath}`, { waitUntil: 'domcontentloaded' })
  const frame = await standaloneFrame(page)
  await expect.poll(() => frame.url(), { timeout: uiReadyTimeout }).toContain('/console/reports')
  return frame
}

async function waitForStandaloneDetails(frame: Frame) {
  await expect(frame.getByText(/^back to reports$/i).first()).toBeVisible({ timeout: uiReadyTimeout })
  await expect(frame.locator('.v-overlay--active')).toHaveCount(0, { timeout: uiReadyTimeout })
}

async function openFirstStandaloneReport(page: Page) {
  const { reportsFrame, reportsPage } = await openStandaloneReports(page)
  const firstReport = reportsPage.getByTestId('report-option').first()
  await expect(firstReport).toBeEnabled()
  await firstReport.click()
  await waitForStandaloneDetails(reportsFrame)
  return reportsFrame
}

async function openNamedStandaloneReport(page: Page, title: string) {
  const { reportsFrame, reportsPage } = await openStandaloneReports(page)
  await reportsPage.getByPlaceholder(/search reports/i).fill(title)

  const report = reportsPage
    .getByTestId('report-option')
    .filter({ has: reportsFrame.getByText(title, { exact: true }) })

  await expect(report).toHaveCount(1, { timeout: uiReadyTimeout })
  await expect(report).toBeEnabled()
  await report.click()
  await waitForStandaloneDetails(reportsFrame)
  await expect(
    reportsFrame.locator('.v-card__title').getByText(title, { exact: true }).first(),
  ).toBeVisible({ timeout: uiReadyTimeout })
  return reportsFrame
}

test('REPORTS context initializes the standalone catalog', async ({ page }) => {
  const { reportsPage } = await openStandaloneReports(page)
  await expect(reportsPage.getByTestId('report-category-title').first()).toBeVisible()
  await expect(reportsPage.getByPlaceholder(/search reports/i)).toBeVisible()
})

test('REPORTS context uses the reports RPC endpoint and never the admin endpoint', async ({ page }) => {
  const reportsRpcRequests: Request[] = []
  const adminRpcRequests: Request[] = []
  page.on('request', request => {
    if (isReportsRpcRequest(request)) reportsRpcRequests.push(request)
    if (isAdminRpcRequest(request)) adminRpcRequests.push(request)
  })

  await openStandaloneReports(page)

  expect(reportsRpcRequests.length).toBeGreaterThan(0)
  expect(adminRpcRequests).toHaveLength(0)
})

test('REPORTS context obtains its manager through ReportsContext', async ({ page }) => {
  const managerRequest = page.waitForRequest(
    request => isReportsRpcRequest(request) && (request.postData() || '').includes('ReportsContext.reportsManager'),
    { timeout: uiReadyTimeout },
  )

  await openStandaloneReports(page)
  await managerRequest
})

test('REPORTS context hides all report-definition management actions', async ({ page }) => {
  const { reportsFrame, reportsPage } = await openStandaloneReports(page)
  await expect(reportsPage.getByRole('button', { name: /add\/import/i })).toHaveCount(0)
  await expect(reportsPage.getByRole('button', { name: /^export$/i })).toHaveCount(0)

  const firstReport = reportsPage.getByTestId('report-option').first()
  await firstReport.click()
  await waitForStandaloneDetails(reportsFrame)
  await expect(reportsFrame.getByRole('button', { name: /^settings$/i })).toHaveCount(0)
})

test('REPORTS context blocks direct create and edit routes', async ({ page }) => {
  let reportsFrame = await openStandalonePath(page, '/reports/create')
  await expect(reportsFrame.getByTestId('reports-page')).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportsFrame.getByRole('button', { name: /^create new$/i })).toHaveCount(0)

  reportsFrame = await openStandalonePath(page, '/reports/edit/__missing__/__missing__')
  await expect(reportsFrame.getByTestId('reports-page')).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportsFrame.getByRole('button', { name: /^create new$/i })).toHaveCount(0)
})

test('REPORTS context survives report navigation and browser history', async ({ page }) => {
  const adminRpcRequests: Request[] = []
  page.on('request', request => {
    if (isAdminRpcRequest(request)) adminRpcRequests.push(request)
  })

  let reportsFrame = await openFirstStandaloneReport(page)
  await expect(page).toHaveURL(/\/reports\/#\/[^/]+\/[^/?]+/)

  await page.goBack()
  reportsFrame = await standaloneFrame(page)
  await expect(reportsFrame.getByTestId('reports-page')).toBeVisible({ timeout: uiReadyTimeout })
  expect(adminRpcRequests, 'Browser history must keep the iframe in REPORTS context').toHaveLength(0)

  await page.goForward()
  reportsFrame = await standaloneFrame(page)
  await expect(reportsFrame.getByText(/^back to reports$/i).first()).toBeVisible({ timeout: 15_000 })
  await expect(reportsFrame.getByRole('button', { name: /^settings$/i })).toHaveCount(0)
  expect(adminRpcRequests, 'Browser history must keep the iframe in REPORTS context').toHaveLength(0)
})

test('REPORTS context initializes timezone and clock through ReportsContext', async ({ page }) => {
  const timezoneRequest = page.waitForRequest(
    request => isReportsRpcRequest(request) && (request.postData() || '').includes('ReportsContext.getTimeZoneOffset'),
    { timeout: uiReadyTimeout },
  )
  const clockRequest = page.waitForRequest(
    request => isReportsRpcRequest(request) && (request.postData() || '').includes('ReportsContext.getMilliseconds'),
    { timeout: uiReadyTimeout },
  )

  const { reportsFrame } = await openStandaloneReports(page)
  await Promise.all([timezoneRequest, clockRequest])

  const timeZoneOffset = await reportsFrame.evaluate(
    () => (window as typeof window & { rpc?: { timeZoneOffset?: number } }).rpc?.timeZoneOffset,
  )
  expect(Number.isFinite(timeZoneOffset)).toBe(true)
})

test('REPORTS context includes an active global condition in its data request', async ({ page }) => {
  const title = requiredReportFixture('NGFW_REPORT_TEXT')
  const { reportsFrame, reportsPage } = await openStandaloneReports(page)

  await reportsPage.getByRole('button', { name: /^add condition$/i }).click()
  const conditionMenu = reportsFrame
    .locator('.v-menu__content:visible')
    .filter({ hasText: /^Add Condition/ })
    .last()
  await conditionMenu.getByLabel(/^column$/i).fill('username')
  await reportsFrame.getByRole('option', { name: /^username$/i }).click()
  await conditionMenu.getByLabel(/^value$/i).fill('admin')
  await conditionMenu.getByRole('button', { name: /^add$/i }).click()
  await expect(reportsPage.getByRole('button', { name: /conditions \(1\)/i })).toBeVisible()

  await reportsPage.getByPlaceholder(/search reports/i).fill(title)
  const report = reportsPage
    .getByTestId('report-option')
    .filter({ has: reportsFrame.getByText(title, { exact: true }) })
  await expect(report).toHaveCount(1, { timeout: uiReadyTimeout })

  const conditionedRequest = page.waitForRequest(
    request => isReportDataRequest(request) && (request.postData() || '').includes('username') && (request.postData() || '').includes('admin'),
    { timeout: uiReadyTimeout },
  )
  await report.click()
  await waitForStandaloneDetails(reportsFrame)
  await conditionedRequest
})

test('REPORTS context exports all EVENT_LIST data through reports CSV', async ({ page }) => {
  const title = requiredReportFixture('NGFW_REPORT_EVENT_LIST')
  let reportsExport: Request | undefined
  const adminDownloads: Request[] = []

  page.on('request', request => {
    if (new URL(request.url()).pathname === '/admin/download') adminDownloads.push(request)
  })
  await page.route('**/reports/csv', async route => {
    reportsExport = route.request()
    await route.fulfill({
      status: 200,
      contentType: 'text/csv',
      headers: { 'Content-Disposition': 'attachment; filename="events.csv"' },
      body: 'time_stamp\n',
    })
  })

  const reportsFrame = await openNamedStandaloneReport(page, title)
  const grid = reportsFrame.locator('.u-grid:visible').first()
  await expect(grid.locator('.ag-center-cols-container .ag-row').first()).toBeVisible({ timeout: uiReadyTimeout })

  await reportsFrame.getByRole('button', { name: /^export csv$/i }).click()
  await reportsFrame.getByText(/^export all events$/i).click()

  await expect.poll(() => reportsExport?.url()).toContain('/reports/csv')
  expect(adminDownloads).toHaveLength(0)
  const payload = new URLSearchParams(reportsExport?.postData() || '')
  expect(payload.get('type')).toBe('eventLogExport')
  expect(payload.get('arg2')).toContain(title)
  expect(payload.get('arg4')).not.toBe('')
})

test('standalone host mirrors iframe report navigation into its hash route', async ({ page }) => {
  await openFirstStandaloneReport(page)
  await expect(page).toHaveURL(/\/reports\/#\/[^/]+\/[^/?]+/, { timeout: uiReadyTimeout })
})

test('chart-only route renders controlled graph data through REPORTS context', async ({ page }) => {
  const title = requiredReportFixture('NGFW_REPORT_PIE_GRAPH')
  const dataRequestPromise = page.waitForRequest(
    request => isReportDataRequest(request) && (request.postData() || '').includes(title),
    { timeout: uiReadyTimeout },
  )

  await openNamedStandaloneReport(page, title)
  const dataRequest = await dataRequestPromise
  // The legacy JSON-RPC serializer emits Java object literals that are not strict JSON.
  const reportUniqueId = dataRequest.postData()?.match(/"uniqueId"\s*:\s*"([^"]+)"/)?.[1]
  expect(reportUniqueId, `Expected ${title} data request to contain its report uniqueId`).toBeTruthy()

  const endDate = Date.now()
  const startDate = endDate - 7 * 24 * 60 * 60 * 1000
  const reportsRpc = page.waitForRequest(isReportsRpcRequest, { timeout: uiReadyTimeout })
  await page.locator('#reports-iframe').evaluate(
    (iframe, src) => {
      ;(iframe as HTMLIFrameElement).src = src
    },
    `/console/reports/chart?${reportsContextQuery}&reportUniqueId=${encodeURIComponent(
      reportUniqueId!,
    )}&startDate=${startDate}&endDate=${endDate}`,
  )

  await reportsRpc
  const reportsFrame = await standaloneFrame(page)
  await expect(reportsFrame.locator('.highcharts-container')).toBeVisible({ timeout: uiReadyTimeout })
  await expect(reportsFrame.locator('.highcharts-point').first()).toBeVisible({ timeout: uiReadyTimeout })
})
