import { configuredOrigin, siteOrigin } from './origin.ts'

const gameParams = ['room', 'demo', 'create', 'tab', 'warrior']
export function isLanding(params: { has(name: string): boolean }) {
  return !gameParams.some((name) => params.has(name))
}
// The landing page lives on the main domain, everything else on the game domain.
// Returns the address a page belongs to when it was opened on the other one.
export function relocate(host: string | null, pathname: string, params: URLSearchParams) {
  const game = configuredOrigin()
  const site = siteOrigin()
  if (site === game) return null
  const home = pathname === '/' || pathname === '/ru' || pathname === '/en'
  const landing = home && isLanding(params)
  const query = params.size ? '?' + params : ''
  if (host === new URL(site).host) return landing ? null : game + pathname + query
  if (host === new URL(game).host && landing)
    return game + (pathname === '/ru' ? '/ru' : '') + '/arena' + query
  return null
}
