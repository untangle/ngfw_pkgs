import { test, expect } from '../../../../../fixtures/legacy-captive-portal-google-oauth'
import { oauthData as data, type OAuthState } from '../../../../../constants/legacy-captive-portal-google-oauth'

const baseline: OAuthState = { mode: 'CUSTOM', id: data.idA, secret: data.secretA }

test('Legacy Captive Portal Google OAuth: U02 U03 E01 E02 X03 X07 saved retention and mode changes', async ({ oauth }) => {
  await oauth.seed(baseline)
  const original = await oauth.export()
  await test.step('U03 E01 X03: Custom no-op retains exact saved envelope', async () => {
    await oauth.commit(baseline, original)
  })
  await test.step('E02 U02: mode-only Save retains exact cipher under Default', async () => {
    await oauth.mode('DEFAULT')
    await oauth.commit({ ...baseline, mode: 'DEFAULT' }, original)
    await oauth.commit({ ...baseline, mode: 'DEFAULT' }, original)
  })
  await test.step('X07 E02: unsaved Custom can export without persisting mode', async () => {
    await oauth.mode('CUSTOM')
    expect(await oauth.export()).toEqual(original)
    await oauth.assertSaved({ ...baseline, mode: 'DEFAULT' }, original)
    await oauth.commit(baseline, original)
  })
})

test('Legacy Captive Portal Google OAuth: E03 E04 E19 X10 ID-only and untouched-secret retention', async ({ oauth }) => {
  await oauth.seed(baseline)
  const original = await oauth.export()
  await test.step('E03: ID-only edit does not open secret editor', async () => {
    await oauth.fillId(data.idB)
    await expect(oauth.secret).toBeHidden()
    await oauth.commit({ ...baseline, id: data.idB }, { ...original, clientId: data.idB })
  })
  await test.step('E04: untouched Change is not a blank replacement', async () => {
    await oauth.editSecret()
    await oauth.commit({ ...baseline, id: data.idB }, { ...original, clientId: data.idB })
  })
  await test.step('E19 X10: untouched Change and ID edit survive Default Save', async () => {
    await oauth.fillId(data.idEdited)
    await oauth.editSecret()
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeHidden()
    await oauth.commit({ ...baseline, mode: 'DEFAULT', id: data.idEdited }, { ...original, clientId: data.idEdited })
  })
})

test('Legacy Captive Portal Google OAuth: E05 E06 E17 E23 X11 manual replacements and mode roundtrip', async ({ oauth }) => {
  await oauth.seed(baseline)
  await test.step('E05 X11: secret-only replacement saved under Default', async () => {
    await oauth.editSecret(data.secretB)
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeVisible()
    await oauth.commit({ ...baseline, mode: 'DEFAULT', secret: data.secretB })
  })
  await test.step('E06 E17 E23: combined edits survive Default/Custom roundtrip', async () => {
    await oauth.mode('CUSTOM')
    await oauth.fillId(data.idB)
    await oauth.editSecret(data.replacement)
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeVisible()
    await oauth.mode('CUSTOM')
    await expect(oauth.secret).toHaveValue(data.replacement)
    await oauth.commit({ mode: 'CUSTOM', id: data.idB, secret: data.replacement })
  })
})

test('Legacy Captive Portal Google OAuth: E07 E08 E16 Cancel retains saved cipher and independent ID edits', async ({ oauth }) => {
  await oauth.seed(baseline)
  const original = await oauth.export()
  await test.step('E07: cancel replacement restores saved secret', async () => {
    await oauth.editSecret(data.replacement)
    await oauth.cancel.click()
    await expect(oauth.pendingManual).toBeHidden()
    await oauth.commit(baseline, original)
  })
  await test.step('E08 E16: cancel removal retains ID edit, including Default Save', async () => {
    await oauth.fillId(data.idB)
    await oauth.editSecret(data.replacement)
    await oauth.fillSecret('')
    await oauth.cancel.click()
    await expect(oauth.id).toHaveValue(data.idB)
    await expect(oauth.secret).toBeHidden()
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeHidden()
    await oauth.commit({ ...baseline, mode: 'DEFAULT', id: data.idB }, { ...original, clientId: data.idB })
  })
})

test('Legacy Captive Portal Google OAuth: E09 E10 E13 E14 clearing ID and then both credentials', async ({ oauth }) => {
  await oauth.seed(baseline)
  const original = await oauth.export()
  await test.step('E09 E10: Custom rejects missing ID; Default keeps cipher-only pair', async () => {
    await oauth.fillId('')
    await oauth.rejected('Client ID', 'This field is required')
    await expect(oauth.secret).toBeHidden()
    await oauth.assertSaved(baseline, original)
    await oauth.mode('DEFAULT')
    await oauth.commit({ ...baseline, mode: 'DEFAULT', id: '' })
  })
  await test.step('E13 E14: explicit removal of both rejects Custom and commits Default', async () => {
    await oauth.seed(baseline)
    const restored = await oauth.export()
    await oauth.fillId('')
    await oauth.editSecret(data.replacement)
    await oauth.fillSecret('')
    await oauth.rejected('Client ID', 'Client Secret', 'This field is required')
    await expect(oauth.secret).toHaveValue('')
    await oauth.assertSaved(baseline, restored)
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeVisible()
    await oauth.commit({ mode: 'DEFAULT', id: '', secret: '' })
  })
})

test('Legacy Captive Portal Google OAuth: E11 E12 E15 E18 deliberate saved-secret removal', async ({ oauth }) => {
  await oauth.seed(baseline)
  await test.step('E11 E18 E12: explicit blank survives mode roundtrip and wins over saved cipher', async () => {
    const original = await oauth.export()
    await oauth.editSecret(data.replacement)
    await oauth.fillSecret('')
    await oauth.rejected('Client Secret', 'This field is required')
    await oauth.assertSaved(baseline, original)
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeVisible()
    await oauth.mode('CUSTOM')
    await expect(oauth.secret).toHaveValue('')
    await oauth.rejected('Client Secret', 'This field is required')
    await oauth.assertSaved(baseline, original)
    await oauth.mode('DEFAULT')
    await oauth.commit({ ...baseline, mode: 'DEFAULT', secret: '' })
  })
  await test.step('E15: whitespace is also deliberate removal, not retention', async () => {
    await oauth.seed(baseline)
    await oauth.editSecret('   ')
    await oauth.mode('DEFAULT')
    await expect(oauth.pendingManual).toBeVisible()
    await oauth.commit({ ...baseline, mode: 'DEFAULT', secret: '' })
  })
})

test('Legacy Captive Portal Google OAuth: E20 E21 E22 E23 replacement fidelity and preview boundaries', async ({ oauth }) => {
  await oauth.seed(baseline)
  await test.step('E20: same plaintext is a replacement without deterministic-cipher assumptions', async () => {
    await oauth.editSecret(data.secretA)
    await oauth.commit(baseline)
  })
  for (const secret of ['x', 'abcd', 'abcde', '  exact-suffix  ']) {
    await test.step(`${secret.length <= 4 ? 'E22' : secret.endsWith('  ') ? 'E21' : 'E23'}: preview for ${secret.length}-character replacement`, async () => {
      await oauth.editSecret(secret)
      await oauth.commit({ ...baseline, secret })
      const exported = await oauth.export()
      expect(exported.encryptedClientSecret).not.toBe(secret)
    })
  }
})
