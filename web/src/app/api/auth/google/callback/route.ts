import { NextResponse, type NextRequest } from 'next/server'
import { supportedLocale } from '../../../../../i18n/routing'
import { getPathname } from '../../../../../i18n/navigation'
import { accounts, IdentityTaken, sessionSeconds } from '../../../../../server/accounts'
import {
  appOrigin,
  googleClient,
  googleIdentity,
  flowCookie,
  sessionCookie,
  sessionOptions,
} from '../../../../../server/google'

export async function GET(req: NextRequest) {
  const origin = appOrigin(req)
  if (!origin) return new Response(null, { status: 403 })
  const browser = req.cookies.get(flowCookie)?.value ?? ''
  const params = req.nextUrl.searchParams
  const db = accounts()
  let locale = supportedLocale(null)
  let joining = false
  const redirect = (error?: string) => {
    const pairing = req.cookies.get('lux_return_code')?.value
    const code = pairing && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(pairing) ? pairing : null
    const href = joining ? '/join' : code ? '/connect' : '/profile'
    const target = new URL(getPathname({ locale, href }), origin)
    if (code) target.searchParams.set('code', code)
    if (error) target.searchParams.set('auth', error)
    const result = NextResponse.redirect(target, 303)
    result.headers.set('Cache-Control', 'no-store')
    result.headers.set('Referrer-Policy', 'no-referrer')
    result.cookies.set(flowCookie, '', { maxAge: 0, path: '/api/auth/google' })
    result.cookies.set('lux_return_code', '', { maxAge: 0, path: '/api/auth/google' })
    return result
  }
  try {
    const flow = db.consumeGoogle(browser, params.get('state') ?? '', origin)
    locale = supportedLocale(flow.locale)
    joining = !!flow.commander
    if (params.get('error') === 'access_denied') return redirect('cancelled')
    const client = googleClient(origin)
    const code = params.get('code')
    if (!client || !code) return redirect('error')
    const { sub, staff } = await googleIdentity(client, code, browser)
    const session = req.cookies.get(sessionCookie)?.value ?? ''
    if (flow.link) {
      if (db.owner(session) !== flow.link) return redirect('error')
      db.linkGoogle(flow.link, sub)
      db.setStaff(flow.link, staff)
      return redirect('linked')
    }
    const token = db.googleSession(sub, session, flow.commander)
    db.setStaff(db.owner(token)!, staff)
    const result = redirect()
    result.cookies.set(sessionCookie, token, sessionOptions(origin, sessionSeconds))
    return result
  } catch (error) {
    if (error instanceof IdentityTaken) return redirect('taken')
    // Provider errors can include the authorization code. Keep them out of responses and logs.
    return redirect('error')
  }
}
