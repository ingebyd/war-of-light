import { NextResponse, type NextRequest } from 'next/server'
import { supportedLocale } from '../../../../i18n/routing'
import { getPathname } from '../../../../i18n/navigation'
import { accounts, requestSeconds } from '../../../../server/accounts'
import { playableRaces } from '../../../../warriors'
import { isNickname } from '../../../../names'
import {
  appOrigin,
  authorizationUrl,
  flowCookie,
  googleClient,
  sessionCookie,
} from '../../../../server/google'

export async function POST(req: NextRequest) {
  const origin = appOrigin(req)
  if (!origin || req.headers.get('origin') !== origin) return new Response(null, { status: 403 })
  const locale = supportedLocale(req.nextUrl.searchParams.get('locale'))
  const client = googleClient(origin)
  if (!client)
    return NextResponse.redirect(origin + getPathname({ locale, href: '/profile' }) + '?auth=setup', 303)
  const db = accounts()
  // Linking adds Google to the open account. A plain sign-in opens the account behind Google.
  const link = req.nextUrl.searchParams.get('link') === '1'
  const owner = link ? db.owner(req.cookies.get(sessionCookie)?.value ?? '') : undefined
  if (link && !owner) return new Response(null, { status: 403 })
  let commander
  if (req.nextUrl.searchParams.get('join') === '1') {
    const form = await req.formData().catch(() => null)
    const race = playableRaces.find((entry) => entry === form?.get('race'))
    const name = form?.get('name')
    if (link || req.nextUrl.searchParams.has('pair') || !race || typeof name !== 'string' || !isNickname(name))
      return new Response(null, { status: 400 })
    commander = { race, name }
  }
  const { browser, state } = db.beginGoogle(
    origin, locale, req.cookies.get(flowCookie)?.value ?? '', owner, commander,
  )
  const res = NextResponse.redirect(authorizationUrl(client, browser, state), 303)
  res.headers.set('Cache-Control', 'no-store')
  const pairing = req.nextUrl.searchParams.get('pair')
  res.cookies.set('lux_return_code', pairing && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(pairing) ? pairing : '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https:'),
    path: '/api/auth/google',
    maxAge: requestSeconds,
  })
  res.cookies.set(flowCookie, browser, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https:'),
    path: '/api/auth/google',
    maxAge: requestSeconds,
  })
  return res
}
