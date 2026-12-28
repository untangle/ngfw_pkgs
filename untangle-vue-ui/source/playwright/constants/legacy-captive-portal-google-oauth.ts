export type Mode = 'DEFAULT' | 'CUSTOM'
export type OAuthState = { mode: Mode; id: string; secret: string }
export type Envelope = {
  version: number
  kind: string
  clientId: string
  encryptedClientSecret: string
}

export const oauthData = {
  idA: 'playwright-a.apps.googleusercontent.com',
  idB: 'playwright-b.apps.googleusercontent.com',
  idEdited: 'playwright-edited.apps.googleusercontent.com',
  secretA: 'synthetic-playwright-secret-AAAA',
  secretB: 'synthetic-playwright-secret-BBBB',
  replacement: 'synthetic-playwright-secret-CCCC',
  badCipher: 'not-a-locally-decryptable-ciphertext',
}

export const fresh: OAuthState = { mode: 'DEFAULT', id: '', secret: '' }
export const modes: Mode[] = ['DEFAULT', 'CUSTOM']
export const noSecret = 'No client secret configured'
export const importedPending = 'Imported client secret - pending Save'
export const manualPending = 'Client secret change - pending Save'
export const preview = (secret: string) => !secret ? noSecret : secret.length <= 4 ? '***' : `***${secret.slice(-4)}`
export const envelopeText = (envelope: unknown) => JSON.stringify(envelope)
export const unusableEnvelope = (): Envelope => ({
  version: 1,
  kind: 'captive-portal-google-oauth',
  clientId: oauthData.idB,
  encryptedClientSecret: oauthData.badCipher,
})
