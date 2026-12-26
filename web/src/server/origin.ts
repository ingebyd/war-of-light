import { productionOrigin, productionSite } from '../pairing.ts'

export function configuredOrigin(
  value = process.env.LUX_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? productionOrigin : 'http://127.0.0.1:3000'),
) {
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('LUX_ORIGIN must be an HTTPS origin or a local HTTP origin')
  return url.origin
}

// The landing page. Other servers show it on the same address as the game.
export function siteOrigin() {
  const game = configuredOrigin()
  return game === productionOrigin ? productionSite : game
}

export function loginUrl(origin: string, key: string, language?: string) {
  return origin + (language === 'ru' ? '/ru' : '') + '/enter#' + key
}

export function appOrigin(req: Request) {
  const origin = configuredOrigin()
  return req.headers.get('host') === new URL(origin).host ? origin : null
}
