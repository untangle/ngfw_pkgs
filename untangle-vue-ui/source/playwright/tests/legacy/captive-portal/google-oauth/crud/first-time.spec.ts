import { test, expect } from '../../../../../fixtures/legacy-captive-portal-google-oauth'
import { fresh, oauthData as data } from '../../../../../constants/legacy-captive-portal-google-oauth'

test('Legacy Captive Portal Google OAuth: U01 F01 F12 X01 empty baseline and fresh type/erase', async ({ oauth }) => {
  await oauth.seed(fresh)
  await test.step('U01 F01: empty Default survives no-op Save', async () => {
    await oauth.assertState(fresh)
    await oauth.commit(fresh)
  })
  await test.step('X01: empty saved credentials cannot be exported', async () => {
    await oauth.mode('CUSTOM')
    await oauth.noExport()
  })
  await test.step('F12: fresh type/erase is not saved-secret removal', async () => {
    await oauth.editSecret(data.replacement)
    await oauth.fillSecret('')
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeHidden()
    await expect(oauth.page.getByText('No client secret configured', { exact: true })).toBeVisible()
    await oauth.commit(fresh)
  })
})

test('Legacy Captive Portal Google OAuth: F02–F08 X21 first-time validation and correction', async ({ oauth }) => {
  await oauth.seed(fresh)
  await oauth.mode('CUSTOM')
  await test.step('F02: both missing; instruct Change without opening editor', async () => {
    await oauth.rejected('Client ID', 'Client Secret', 'Click Change to enter a client secret.')
    await expect(oauth.secret).toBeHidden()
    await oauth.assertSaved(fresh)
  })
  await test.step('F03 F04: ID-only and untouched editor still need secret', async () => {
    await oauth.fillId(data.idB)
    await oauth.rejected('Client Secret', 'Click Change to enter a client secret.')
    await oauth.editSecret()
    await oauth.rejected('Client Secret', 'This field is required')
    await expect(oauth.cancel).toBeVisible()
    await expect(oauth.secret).toHaveValue('')
    await oauth.assertSaved(fresh)
  })
  await test.step('F06: secret-only rejection preserves replacement', async () => {
    await oauth.fillId('')
    await oauth.fillSecret(data.secretB)
    await oauth.rejected('Client ID', 'This field is required')
    await expect(oauth.secret).toHaveValue(data.secretB)
    await oauth.assertSaved(fresh)
  })
  await test.step('F07: invalid syntax and overlong ID are distinct rules', async () => {
    for (const [id, error] of [['bad id!', 'Enter a valid OAuth client ID.'], ['a'.repeat(257), 'The maximum length for this field is 256']]) {
      await oauth.fillId(id)
      await oauth.rejected('Client ID', error)
      await expect(oauth.secret).toHaveValue(data.secretB)
      await oauth.assertSaved(fresh)
    }
  })
  await test.step('F08 F05 X21: whitespace secret rejected; correct and persist', async () => {
    await oauth.fillId(data.idB)
    await oauth.fillSecret('   ')
    await oauth.rejected('Client Secret', 'This field is required')
    await expect(oauth.secret).toHaveValue('   ')
    await oauth.assertSaved(fresh)
    await oauth.fillSecret(data.secretB)
    await oauth.commit({ mode: 'CUSTOM', id: data.idB, secret: data.secretB })
  })
})

test('Legacy Captive Portal Google OAuth: F09 X11 complete first-time pair saved inactive', async ({ oauth }) => {
  await oauth.seed(fresh)
  await oauth.mode('CUSTOM')
  await oauth.fillId(data.idB)
  await oauth.editSecret(data.secretB)
  await oauth.mode('DEFAULT')
  await expect(oauth.pendingManual).toBeVisible()
  await expect(oauth.id).toHaveValue(data.idB)
  await oauth.commit({ mode: 'DEFAULT', id: data.idB, secret: data.secretB })
})

test('Legacy Captive Portal Google OAuth: F10 F11 F13 F14 X06 incomplete Default pairs and completion', async ({ oauth }) => {
  await oauth.seed(fresh)
  await test.step('F13 F14 F10: Cancel retains ID, not secret; ID-only Default allowed', async () => {
    await oauth.mode('CUSTOM')
    await oauth.fillId(data.idB)
    await oauth.editSecret(data.secretB)
    await oauth.cancel.click()
    await oauth.rejected('Client Secret', 'Click Change to enter a client secret.')
    await oauth.assertSaved(fresh)
    await expect(oauth.id).toHaveValue(data.idB)
    await oauth.mode('DEFAULT')
    await oauth.commit({ mode: 'DEFAULT', id: data.idB, secret: '' })
    await oauth.mode('CUSTOM')
    await oauth.noExport()
    await oauth.rejected('Client Secret', 'Click Change to enter a client secret.')
    await oauth.editSecret(data.secretB)
    await oauth.commit({ mode: 'CUSTOM', id: data.idB, secret: data.secretB })
  })
  await test.step('F11 X06: cipher-only Default allowed; Custom requires ID', async () => {
    await oauth.seed(fresh)
    await oauth.mode('CUSTOM')
    await oauth.editSecret(data.secretA)
    await oauth.mode('DEFAULT')
    const partial = { mode: 'DEFAULT' as const, id: '', secret: data.secretA }
    await oauth.commit(partial)
    await oauth.mode('CUSTOM')
    await oauth.noExport()
    await oauth.rejected('Client ID', 'This field is required')
    await oauth.assertSaved(partial)
    await oauth.fillId(data.idA)
    await oauth.commit({ mode: 'CUSTOM', id: data.idA, secret: data.secretA })
  })
})

test('Legacy Captive Portal Google OAuth: F16 X09 inactive ID rules and Export/Import inconsistency', async ({ oauth }) => {
  await oauth.seed(fresh)
  let baseline = fresh
  for (const id of [' bad id! ', 'a'.repeat(257), ` ${data.idB} `, '   ']) {
    await test.step(`Default trims and permits ID category: ${id.trim() === '' ? 'blank' : id.length > 256 ? 'overlong' : id.includes('!') ? 'malformed' : 'surrounding spaces'}`, async () => {
      await oauth.mode('CUSTOM')
      await oauth.fillId(id)
      await oauth.editSecret(data.secretB)
      await oauth.rejected('Client ID')
      await oauth.assertSaved(baseline)
      await oauth.mode('DEFAULT')
      baseline = { mode: 'DEFAULT', id: id.trim(), secret: data.secretB }
      await oauth.commit(baseline)
      if (id.includes('!') || id.length > 256) {
        const exported = await oauth.savedEnvelope()
        await oauth.mode('CUSTOM')
        await oauth.invalidFile(JSON.stringify(exported), 'Select a valid Captive Portal Google OAuth credentials export.')
        await expect(oauth.id).toHaveValue(id.trim())
      }
    })
  }
})
