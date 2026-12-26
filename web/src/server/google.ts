import { OAuth2Client, CodeChallengeMethod } from 'google-auth-library'
import { createHash } from 'node:crypto'
import { AccountError } from './accounts.ts'

export const callbackPath = '/api/auth/google/callback'
export const flowCookie = 'lux_google'
export const sessionCookie = 'lux_session'

export { appOrigin } from './origin.ts'

export function googleClient(origin: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID,
    clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) return null
  return new OAuth2Client({ clientId, clientSecret, redirectUri: origin + callbackPath })
}

// The opaque browser cookie is private. The authorization URL contains only derived values.
function digest(value: string) {
  return createHash('sha256').update(value).digest('base64url')
}
export function authorizationUrl(client: OAuth2Client, browser: string, state: string) {
  const verifier = digest('pkce:' + browser)
  const url = new URL(
    client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account',
      access_type: 'online',
      code_challenge_method: CodeChallengeMethod.S256,
      code_challenge: digest(verifier),
    }),
  )
  url.searchParams.set('nonce', digest('nonce:' + browser))
  return url
}
export function sessionOptions(origin: string, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https:'),
    path: '/api',
    maxAge,
  } as const
}
// The account identifier, and for colleagues of the company only their first name.
// Names and portraits on the site still come from the game; the e-mail is never kept.
export async function googleIdentity(client: OAuth2Client, code: string, browser: string) {
  const { tokens } = await client.getToken({ code, codeVerifier: digest('pkce:' + browser) })
  if (!tokens.id_token) throw new AccountError()
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: client._clientId })
  const claims = ticket.getPayload()
  if (!claims?.sub || !('nonce' in claims) || claims.nonce !== digest('nonce:' + browser))
    throw new AccountError()
  return { sub: claims.sub, staff: staffName(claims) }
}
export const staffDomain = 'bitstarz.com'
// Google confirms the workspace domain in `hd`, so a personal address that merely ends
// with the domain does not count.
export function staffName(claims: { hd?: string; email?: string; email_verified?: boolean; given_name?: string }) {
  const ok =
    claims.hd === staffDomain &&
    claims.email_verified === true &&
    !!claims.email?.toLowerCase().endsWith('@' + staffDomain)
  return ok ? (claims.given_name ?? '').trim().slice(0, 40) : null
}
