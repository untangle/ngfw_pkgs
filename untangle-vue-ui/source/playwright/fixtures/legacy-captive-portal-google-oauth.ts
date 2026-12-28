import { expect, test as base, type Page } from '@playwright/test'
import {
  type Envelope, type Mode, type OAuthState, importedPending, manualPending,
  noSecret, oauthData, preview,
} from '../constants/legacy-captive-portal-google-oauth'

export const oauthPath = '/admin/index.do#config/administration/google'
const savedMessage = 'Administration settings saved!'

export class OAuthScreen {
  constructor(readonly page: Page) {}

  get id() { return this.page.getByRole('textbox', { name: 'Client ID:', exact: true }) }
  get secret() { return this.page.getByPlaceholder('Enter new client secret', { exact: true }) }
  get change() { return this.page.getByRole('button', { name: /Change$/ }) }
  get cancel() { return this.page.getByRole('button', { name: /Cancel$/ }) }
  get importButton() { return this.page.getByRole('button', { name: /Import$/ }) }
  get exportButton() { return this.page.getByRole('button', { name: /Export$/ }) }
  get saveButton() { return this.page.getByRole('button', { name: /Save$/ }) }
  get alert() { return this.page.getByRole('alertdialog') }
  get pendingImport() { return this.page.getByText(importedPending, { exact: true }) }
  get pendingManual() { return this.page.getByText(manualPending, { exact: true }) }

  radio(mode: Mode) {
    return this.page.getByRole('radio', {
      name: mode === 'DEFAULT' ? 'Default OAuth Credentials' : 'Custom OAuth Credentials', exact: true,
    })
  }

  async ready() {
    await expect(this.page.getByRole('tab', { name: 'Google', exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
    await expect(this.saveButton).toBeEnabled()
    await expect(this.page.getByRole('progressbar')).toHaveCount(0)
    await expect.poll(async () => (await this.radio('DEFAULT').isChecked()) || (await this.radio('CUSTOM').isChecked()), { timeout: 30_000 }).toBe(true)
  }

  async open() {
    await this.page.goto(oauthPath)
    await this.ready()
  }

  async reload() {
    await this.page.reload()
    await this.ready()
  }

  async mode(mode: Mode) {
    await this.radio(mode).check()
    await expect(this.radio(mode)).toBeChecked()
    if (mode === 'CUSTOM') await expect(this.id).toBeEnabled()
    else {
      await expect(this.id).toBeDisabled()
      await expect(this.secret).toBeHidden()
      await expect(this.cancel).toBeHidden()
      await expect(this.change).toBeDisabled()
      await expect(this.importButton).toBeDisabled()
      await expect(this.exportButton).toBeDisabled()
    }
  }

  async editSecret(value?: string, acceptOverride = true) {
    const imported = await this.pendingImport.isVisible()
    await this.change.click()
    if (imported) {
      await expect(this.alert).toContainText('Entering a new client secret will override the imported secret')
      await this.answer(acceptOverride)
      if (!acceptOverride) return
    }
    await expect(this.secret).toBeVisible()
    await expect(this.secret).toHaveValue('')
    await expect(this.secret).toHaveAttribute('type', 'password')
    await expect(this.secret).toHaveAttribute('autocomplete', 'new-password')
    if (value !== undefined) await this.fillSecret(value)
  }

  async fillId(value: string) {
    await this.id.click()
    await this.id.fill(value)
    await this.id.press('Tab')
    await expect(this.id).toHaveValue(value)
  }

  async fillSecret(value: string) {
    await this.secret.click()
    await this.secret.fill(value)
    await this.secret.press('Tab')
    await expect(this.secret).toHaveValue(value)
  }

  async answer(yes: boolean) {
    await this.alert.getByRole('button', { name: yes ? 'Yes' : 'No', exact: true }).click()
    await expect(this.alert).toBeHidden()
  }

  async save() {
    await expect(this.page.getByText(savedMessage, { exact: true })).toBeHidden({ timeout: 15_000 })
    await this.saveButton.click()
    await expect(this.page.getByText(savedMessage, { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(this.page.getByRole('progressbar')).toHaveCount(0)
    await expect(this.secret).toBeHidden()
    await expect(this.pendingImport).toBeHidden()
    await expect(this.pendingManual).toBeHidden()
  }

  async rejected(...labels: string[]) {
    const toast = this.page.getByRole('dialog').filter({ hasText: 'Check invalid fields!' })
    await expect(toast).toBeHidden({ timeout: 10_000 })
    await expect(this.page.getByText(savedMessage, { exact: true })).toBeHidden({ timeout: 10_000 })
    await this.saveButton.click()
    await expect(toast).toBeVisible()
    for (const label of labels) {
      await expect(toast).toContainText(label)
    }
    await expect(this.page.getByText(savedMessage, { exact: true })).toBeHidden()
  }

  async assertState(state: OAuthState) {
    await expect(this.radio(state.mode)).toBeChecked()
    await expect(this.id).toHaveValue(state.id)
    const display = this.page.getByText(preview(state.secret), { exact: true })
    await expect(display).toBeVisible()
    const escaped = preview(state.secret).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await expect(display).toHaveText(new RegExp(`^${escaped}$`))
    if (state.mode === 'DEFAULT') await expect(this.id).toBeDisabled()
    else await expect(this.id).toBeEnabled()
    await expect(this.secret).toBeHidden()
    await expect(this.pendingImport).toBeHidden()
    await expect(this.pendingManual).toBeHidden()
  }

  async persisted(state: OAuthState) {
    await this.reload()
    await this.assertState(state)
  }

  async savedEnvelope() {
    const wasDefault = await this.radio('DEFAULT').isChecked()
    await this.mode('CUSTOM')
    const envelope = await this.export()
    if (wasDefault) await this.mode('DEFAULT')
    return envelope
  }

  async assertSaved(state: OAuthState, envelope?: Envelope) {
    const page = await this.page.context().newPage()
    try {
      const saved = new OAuthScreen(page)
      await saved.open()
      await saved.assertState(state)
      if (envelope) expect(await saved.savedEnvelope()).toEqual(envelope)
    } finally {
      await page.close()
    }
  }

  async commit(state: OAuthState, envelope?: Envelope) {
    await this.save()
    await this.persisted(state)
    if (envelope) expect(await this.savedEnvelope()).toEqual(envelope)
  }

  async seed(state: OAuthState) {
    await this.mode('CUSTOM')
    await this.fillId(state.id)
    await this.editSecret(state.secret || 'synthetic-removal-intent')
    if (!state.secret) await this.fillSecret('')
    await this.mode(state.mode)
    await this.save()
    await this.persisted(state)
  }

  async seedImported(envelope: Envelope, mode: Mode, secret: string) {
    await this.mode('CUSTOM')
    await this.import(envelope)
    await this.mode(mode)
    await this.save()
    await this.persisted({ mode, id: envelope.clientId, secret })
  }

  async chooseFile(contents?: string) {
    const chooserPromise = this.page.waitForEvent('filechooser')
    await this.importButton.click()
    const chooser = await chooserPromise
    await chooser.setFiles(contents === undefined ? [] : {
      name: 'oauth-test.json', mimeType: 'application/json', buffer: Buffer.from(contents),
    })
  }

  async import(envelope: unknown, confirm = true) {
    await this.chooseFile(JSON.stringify(envelope))
    await expect(this.alert).toContainText('Import new Captive Portal Google OAuth credentials?')
    await this.answer(confirm)
    if (confirm) {
      await expect(this.pendingImport).toBeVisible()
      await expect(this.secret).toBeHidden()
    }
  }

  async invalidFile(contents: string, message: string) {
    await this.chooseFile(contents)
    await expect(this.alert).toContainText(message)
    await this.alert.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(this.alert).toBeHidden()
  }

  async export(): Promise<Envelope> {
    const downloadPromise = this.page.waitForEvent('download')
    await this.exportButton.click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('captive-portal-google-oauth.json')
    const stream = await download.createReadStream()
    if (!stream) throw new Error('OAuth export did not supply a download stream')
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
    const envelope = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Envelope
    expect(Object.keys(envelope).sort()).toEqual(['clientId', 'encryptedClientSecret', 'kind', 'version'])
    expect(envelope.version).toBe(1)
    expect(envelope.kind).toBe('captive-portal-google-oauth')
    expect(typeof envelope.encryptedClientSecret).toBe('string')
    expect(envelope.encryptedClientSecret.trim().length).toBeGreaterThan(0)
    expect(JSON.stringify(envelope)).not.toContain(oauthData.secretA)
    expect(JSON.stringify(envelope)).not.toContain(oauthData.secretB)
    expect(JSON.stringify(envelope)).not.toContain(oauthData.replacement)
    return envelope
  }

  async noExport() {
    const downloads: string[] = []
    const record = () => downloads.push('download')
    this.page.on('download', record)
    try {
      await this.exportButton.click()
      await expect(this.alert).toContainText('No Captive Portal Google OAuth credentials are configured.')
      await this.alert.getByRole('button', { name: 'OK', exact: true }).click()
      expect(downloads).toEqual([])
    } finally {
      this.page.off('download', record)
    }
  }

  async leave(confirm?: boolean) {
    await this.page.getByRole('button', { name: /Back to Config$/ }).click()
    if (confirm !== undefined) {
      await expect(this.alert).toContainText('There are unsaved settings which will be lost.')
      await this.answer(confirm)
    }
    if (confirm === false) await expect(this.page).toHaveURL(/#config\/administration\/google$/)
    else await expect(this.page).toHaveURL(/#config$/)
  }
}

type Credentials = { first: Envelope; second: Envelope }

export const test = base.extend<{ oauth: OAuthScreen }, { credentials: Credentials }>({
  oauth: async ({ page }, use) => {
    const screen = new OAuthScreen(page)
    await screen.open()
    await use(screen)
  },
  credentials: [async ({ browser }, use, workerInfo) => {
    const context = await browser.newContext({
      baseURL: workerInfo.project.use.baseURL,
      storageState: workerInfo.project.use.storageState,
      ignoreHTTPSErrors: true,
    })
    try {
      const screen = new OAuthScreen(await context.newPage())
      await screen.open()
      await screen.seed({ mode: 'CUSTOM', id: oauthData.idA, secret: oauthData.secretA })
      const first = await screen.export()
      await screen.seed({ mode: 'CUSTOM', id: oauthData.idB, secret: oauthData.secretB })
      const second = await screen.export()
      await use({ first, second })
    } finally {
      await context.close()
    }
  }, { scope: 'worker', timeout: 120_000 }],
})

export { expect, noSecret }
