import { test, expect } from '../../../../../fixtures/legacy-captive-portal-google-oauth'
import { fresh, oauthData as data, type OAuthState } from '../../../../../constants/legacy-captive-portal-google-oauth'

const invalidExport = 'Select a valid Captive Portal Google OAuth credentials export.'

for (const stage of ['fresh', 'saved', 'manual', 'imported'] as const) {
  test(`Legacy Captive Portal Google OAuth: I01 I02 I18 N01–N11 N14 import-file contract with ${stage} state`, async ({ oauth, credentials }) => {
    const baseline: OAuthState = stage === 'fresh' ? fresh : { mode: 'CUSTOM', id: data.idA, secret: data.secretA }
    await oauth.seed(baseline)
    const saved = stage === 'fresh' ? undefined : await oauth.export()
    await oauth.mode('CUSTOM')
    if (stage === 'manual') {
      await oauth.fillId(data.idEdited)
      await oauth.editSecret(data.replacement)
    }
    if (stage === 'imported') {
      await oauth.import(credentials.second)
      await oauth.fillId(data.idEdited)
    }
    const stagedId = stage === 'fresh' ? '' : stage === 'saved' ? data.idA : data.idEdited
    const assertStaged = async () => {
      await expect(oauth.radio('CUSTOM')).toBeChecked()
      await expect(oauth.id).toHaveValue(stagedId)
      if (stage === 'manual') {
        await expect(oauth.secret).toBeVisible()
        await expect(oauth.cancel).toBeVisible()
        await expect(oauth.secret).toHaveValue(data.replacement)
      } else await expect(oauth.secret).toBeHidden()
      if (stage === 'imported') await expect(oauth.pendingImport).toBeVisible()
      else await expect(oauth.pendingImport).toBeHidden()
      if (stage === 'fresh' || stage === 'saved') {
        await expect(oauth.page.getByText(stage === 'fresh' ? 'No client secret configured' : '***AAAA', { exact: true })).toBeVisible()
      }
    }
    await test.step('I01 I02: canceled picker and declined valid import preserve staged state', async () => {
      await oauth.chooseFile()
      await assertStaged()
      await oauth.import(credentials.first, false)
      await assertStaged()
      await oauth.assertSaved(baseline, saved)
    })
    const valid = credentials.second
    const invalid: { id: string; name: string; value: unknown }[] = [
      ...[null, true, 1, 'text', [], {}].map(value => ({ id: 'N04', name: `shape ${JSON.stringify(value)}`, value })),
      ...[undefined, null, 2, '1'].map(version => ({ id: 'N05', name: `version ${String(version)}`, value: { ...valid, version } })),
      ...[undefined, null, 1, 'other'].map(kind => ({ id: 'N06', name: `kind ${String(kind)}`, value: { ...valid, kind } })),
      ...[undefined, null, 1, '', '   '].map(clientId => ({ id: 'N07', name: `ID ${JSON.stringify(clientId)}`, value: { ...valid, clientId } })),
      ...['bad id', 'bad!', ` ${data.idB}`, `${data.idB} `, 'a'.repeat(257)].map((clientId, index) => ({ id: 'N08', name: `ID syntax/length variant ${index + 1}`, value: { ...valid, clientId } })),
      ...[undefined, null, 1, '', '   '].map(encryptedClientSecret => ({ id: 'N09', name: `cipher ${JSON.stringify(encryptedClientSecret)}`, value: { ...valid, encryptedClientSecret } })),
      { id: 'N10', name: 'plaintext without ciphertext', value: { version: 1, kind: valid.kind, clientId: data.idB, clientSecret: data.replacement } },
    ]
    await test.step('N01 N03: byte-size and JSON parsing rejections preserve staging', async () => {
      for (const [name, contents, message] of [
        ['8193 bytes', ' '.repeat(8193), 'The selected file is larger than the accepted maximum.'],
        ['empty file', '', 'The selected file is not valid JSON.'],
        ['malformed JSON', '{', 'The selected file is not valid JSON.'],
      ]) {
        await test.step(name, async () => {
          await oauth.invalidFile(contents, message)
          await assertStaged()
        })
      }
      await oauth.assertSaved(baseline, saved)
    })
    for (const row of invalid) {
      await test.step(`${row.id}: ${row.name}`, async () => {
        await oauth.invalidFile(JSON.stringify(row.value), invalidExport)
        await assertStaged()
      })
    }
    await oauth.assertSaved(baseline, saved)
    if (stage === 'manual') {
      await test.step('Rejected files retain manual edit intent, not just password text', async () => {
        await oauth.mode('DEFAULT')
        await expect(oauth.pendingManual).toBeVisible()
        await oauth.mode('CUSTOM')
        await assertStaged()
      })
    }
    await test.step('N02: exactly 8192 bytes reaches confirmation; declining preserves staging', async () => {
      const json = JSON.stringify(valid)
      const padded = json + ' '.repeat(8192 - Buffer.byteLength(json))
      expect(Buffer.byteLength(padded)).toBe(8192)
      await oauth.chooseFile(padded)
      await expect(oauth.alert).toContainText('Import new Captive Portal Google OAuth credentials?')
      await oauth.answer(false)
      await assertStaged()
      await oauth.assertSaved(baseline, saved)
    })
    await test.step('N11: accepted extras ignored, mode unchanged, previous plaintext cleared', async () => {
      await oauth.import({ ...valid, clientSecret: data.replacement, cpOAuthClientSecret: data.replacement, cpOAuthClientSecretRedacted: 'fake-preview', cpOAuthCredentialMode: 'DEFAULT' })
      await expect(oauth.radio('CUSTOM')).toBeChecked()
      await expect(oauth.id).toHaveValue(data.idB)
      await expect(oauth.page.getByText('fake-preview', { exact: true })).toBeHidden()
      await oauth.editSecret()
      await expect(oauth.secret).toHaveValue('')
      await oauth.cancel.click()
      await expect(oauth.pendingImport).toBeVisible()
      await oauth.assertSaved(baseline, saved)
    })
    await test.step('N14: valid 1- and 256-character IDs stage without a Save', async () => {
      for (const clientId of ['a', 'a'.repeat(256)]) {
        await oauth.import({ ...valid, clientId })
        await expect(oauth.id).toHaveValue(clientId)
        await expect(oauth.pendingImport).toBeVisible()
        await expect(oauth.radio('CUSTOM')).toBeChecked()
      }
      await oauth.assertSaved(baseline, saved)
    })
  })
}
