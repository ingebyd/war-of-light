import createMiddleware from 'next-intl/middleware'
import { NextResponse, type NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { relocate } from './server/hosts'

const locales = createMiddleware(routing)
export default function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl
  const target = relocate(req.headers.get('host'), pathname, searchParams)
  return target ? NextResponse.redirect(target) : locales(req)
}
export const config = { matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'] }
