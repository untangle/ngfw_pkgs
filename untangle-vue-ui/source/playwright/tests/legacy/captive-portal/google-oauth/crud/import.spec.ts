import { test, expect } from '../../../../../fixtures/legacy-captive-portal-google-oauth'
import { fresh, oauthData as data, unusableEnvelope, type OAuthState } from '../../../../../constants/legacy-captive-portal-google-oauth'

const baseline: OAuthState = { mode: 'CUSTOM', id: data.idA, secret: data.secretA }
const imported: OAuthState = { mode: 'CUSTOM', id: data.idB, secret: data.secretB }

test('Legacy Captive Portal Google OAuth: I03 I04 I17 I23 Custom import creation, replacement and identical-cipher retention', async ({ oauth, credentials }) => {
  await oauth.seed(fresh)
  await test.step('I03: fresh Custom import stages then persists exact envelope', async () => {
    await oauth.mode('CUSTOM')
    await oauth.import(credentials.second)
    await expect(oauth.id).toHaveValue(data.idB)
    await oauth.assertSaved(fresh)
    await oauth.commit(imported, credentials.second)
  })
  await test.step('I04: import replaces an existing saved pair', async () => {
    await oauth.import(credentials.first)
    await oauth.commit(baseline, credentials.first)
  })
  await test.step('I17: last confirmed import wins over the staged pair', async () => {
    await oauth.import(credentials.first)
    await oauth.import(credentials.second)
    await expect(oauth.id).toHaveValue(data.idB)
    await oauth.commit(imported, credentials.second)
  })
  await test.step('I23: identical usable cipher with another ID is retained exactly', async () => {
    const edited = { ...credentials.second, clientId: data.idEdited }
    await oauth.import(edited)
    await oauth.commit({ ...imported, id: data.idEdited }, edited)
  })
})

test('Legacy Captive Portal Google OAuth: I05 I07 I15 I16 I23 inactive import and ID-only edits', async ({ oauth, credentials }) => {
  await oauth.seed(baseline)
  await test.step('I05: Default preserves and commits imported pair', async () => {
    await oauth.import(credentials.second)
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingImport).toBeVisible()
    await oauth.commit({ ...imported, mode: 'DEFAULT' }, credentials.second)
  })
  await test.step('I07 I23: imported ID-only edit retains identical usable cipher under Default', async () => {
    await oauth.mode('CUSTOM')
    await oauth.import(credentials.second)
    await oauth.fillId(data.idEdited)
    await expect(oauth.secret).toBeHidden()
    await oauth.mode('DEFAULT')
    await oauth.commit({ ...imported, mode: 'DEFAULT', id: data.idEdited }, { ...credentials.second, clientId: data.idEdited })
  })
  await test.step('I15 I16: erased imported ID rejects Custom but permits Default', async () => {
    const saved: OAuthState = { ...imported, mode: 'DEFAULT', id: data.idEdited }
    await oauth.mode('CUSTOM')
    await oauth.import(credentials.first)
    await oauth.fillId('')
    await oauth.rejected('Client ID', 'This field is required')
    await expect(oauth.pendingImport).toBeVisible()
    await oauth.assertSaved(saved, { ...credentials.second, clientId: data.idEdited })
    await oauth.mode('DEFAULT')
    await oauth.commit({ mode: 'DEFAULT', id: '', secret: data.secretA })
  })
})

test('Legacy Captive Portal Google OAuth: I06 confirmed import overrides pending replacement and removal', async ({ oauth, credentials }) => {
  await oauth.seed(baseline)
  for (const removal of [false, true]) {
    await test.step(`I06: import overrides manual ${removal ? 'removal' : 'replacement'}`, async () => {
      await oauth.fillId(data.idEdited)
      await oauth.editSecret(data.replacement)
      if (removal) await oauth.fillSecret('')
      await oauth.import(credentials.second)
      await expect(oauth.id).toHaveValue(data.idB)
      await expect(oauth.pendingManual).toBeHidden()
      await oauth.editSecret()
      await expect(oauth.secret).toHaveValue('')
      await oauth.cancel.click()
      await expect(oauth.pendingImport).toBeVisible()
      await oauth.commit(imported, credentials.second)
    })
  }
})

test('Legacy Captive Portal Google OAuth: I08 I09 I11 I14 I18 imported-secret retention through warning and Cancel', async ({ oauth, credentials }) => {
  await oauth.seed(baseline)
  await oauth.import(credentials.second)
  await test.step('I08 I09: decline override, then accept untouched editor; import remains candidate', async () => {
    await oauth.editSecret(undefined, false)
    await expect(oauth.secret).toBeHidden()
    await expect(oauth.pendingImport).toBeVisible()
    await oauth.editSecret()
    await oauth.commit(imported, credentials.second)
  })
  for (const removal of [false, true]) {
    await test.step(`${removal ? 'I14' : 'I11'} I18: canceled second import and manual ${removal ? 'removal' : 'replacement'} restore first import`, async () => {
      await oauth.seed(imported)
      await oauth.import(credentials.first)
      await oauth.fillId(data.idEdited)
      await oauth.editSecret(data.replacement)
      if (removal) await oauth.fillSecret('')
      await oauth.chooseFile()
      await expect(oauth.secret).toHaveValue(removal ? '' : data.replacement)
      await oauth.import(credentials.second, false)
      await expect(oauth.id).toHaveValue(data.idEdited)
      await expect(oauth.secret).toHaveValue(removal ? '' : data.replacement)
      await oauth.cancel.click()
      await expect(oauth.pendingImport).toBeVisible()
      await expect(oauth.id).toHaveValue(data.idEdited)
      await oauth.commit({ ...baseline, id: data.idEdited }, { ...credentials.first, clientId: data.idEdited })
    })
  }
})

test('Legacy Captive Portal Google OAuth: I10 I19 manual replacement overrides imported cipher across mode roundtrip', async ({ oauth, credentials }) => {
  await oauth.seed(baseline)
  await oauth.import(credentials.second)
  await oauth.editSecret(data.replacement)
  await oauth.mode('DEFAULT')
  await expect(oauth.pendingManual).toBeVisible()
  await expect(oauth.pendingImport).toBeHidden()
  await oauth.mode('CUSTOM')
  await expect(oauth.secret).toHaveValue(data.replacement)
  await oauth.commit({ ...imported, secret: data.replacement })
  const saved = await oauth.export()
  expect(saved.encryptedClientSecret).not.toBe(credentials.second.encryptedClientSecret)
})

test('Legacy Captive Portal Google OAuth: I12 I13 explicit imported-secret removal rejects Custom and commits Default', async ({ oauth, credentials }) => {
  await oauth.seed(baseline)
  const original = await oauth.export()
  await oauth.import(credentials.second)
  await oauth.editSecret(data.replacement)
  await oauth.fillSecret('')
  await oauth.rejected('Client Secret', 'This field is required')
  await expect(oauth.secret).toHaveValue('')
  await expect(oauth.id).toHaveValue(data.idB)
  await oauth.assertSaved(baseline, original)
  await oauth.mode('DEFAULT')
  await expect(oauth.pendingManual).toBeVisible()
  await oauth.commit({ ...imported, mode: 'DEFAULT', secret: '' })
})

for (const mode of ['CUSTOM', 'DEFAULT'] as const) {
  test(`Legacy Captive Portal Google OAuth: I20 I21 N12 X21 bad-cipher Save rejection and recovery in ${mode}`, async ({ oauth }) => {
    await oauth.seed(baseline)
    const original = await oauth.export()
    await oauth.import(unusableEnvelope())
    await oauth.mode(mode)
    await test.step('I20 N12: accepted structure is not proof of usable ciphertext', async () => {
      await oauth.saveButton.click()
      const error = oauth.page.getByRole('dialog')
        .filter({ hasText: 'Exception!' })
        .filter({ hasText: 'client secret could not be decrypted' }).first()
      await expect(error).toBeVisible({ timeout: 30_000 })
      await expect(error).toContainText('client secret could not be decrypted', { timeout: 30_000 })
      await expect(oauth.page.getByText('Administration settings saved!', { exact: true })).toBeHidden()
      await expect(oauth.pendingImport).toBeVisible()
      await expect(oauth.id).toHaveValue(data.idB)
      await oauth.assertSaved(baseline, original)
    })
    await test.step('I21 X21: Cancel preserves bad import; correction supersedes it and persists', async () => {
      await oauth.mode('CUSTOM')
      await oauth.editSecret(data.replacement)
      await oauth.cancel.click()
      await expect(oauth.pendingImport).toBeVisible()
      await oauth.editSecret(data.replacement)
      await oauth.mode(mode)
      await oauth.commit({ mode, id: data.idB, secret: data.replacement })
    })
  })
}
