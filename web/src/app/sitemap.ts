import { configuredOrigin, siteOrigin } from '../server/origin'
import { recentBattles } from '../server/battles'

export const dynamic = 'force-dynamic'
export default function sitemap() {
  const origin = configuredOrigin()
  const site = siteOrigin()
  const page = (base: string, path: string, lastModified?: Date) => {
    const en = base + (path || '/')
    const ru = base + '/ru' + path
    const alternates = { languages: { en, ru, 'x-default': en } }
    return [en, ru].map((url) => ({ url, lastModified, alternates }))
  }
  return [
    ...page(site, ''),
    ...['/arena', '/join', '/how-to', '/leaderboard', '/changelog'].flatMap((path) => page(origin, path)),
    ...recentBattles().flatMap((b) => page(origin, '/battles/' + b.id, new Date(b.ended))),
  ]
}
