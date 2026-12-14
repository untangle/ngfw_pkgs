import { test, expect } from '../../../../../fixtures/legacy-captive-portal-google-oauth'

test('Legacy Captive Portal Google OAuth smoke: U04–U07 controls and blank password editor (no Save)', async ({ oauth }) => {
  await oauth.mode('DEFAULT')
  await expect(oauth.id).toBeDisabled()
  await expect(oauth.change).toBeDisabled()
  await expect(oauth.importButton).toBeDisabled()
  await expect(oauth.exportButton).toBeDisabled()
  await expect(oauth.page.getByRole('button', { name: /Clear$/ })).toHaveCount(0)
  await oauth.mode('CUSTOM')
  await expect(oauth.change).toBeEnabled()
  await expect(oauth.importButton).toBeEnabled()
  await expect(oauth.exportButton).toBeEnabled()
  await expect(oauth.secret).toBeHidden()
  await oauth.editSecret()
  await expect(oauth.cancel).toBeVisible()
  await oauth.cancel.click()
  await expect(oauth.secret).toBeHidden()
})
