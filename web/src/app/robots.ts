import { configuredOrigin } from '../server/origin'

export const dynamic = 'force-dynamic'
export default function robots() {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/agents'],
      // Private pages stay open here: crawlers have to read their noindex tag.
      disallow: ['/api/'],
    },
    sitemap: configuredOrigin() + '/sitemap.xml',
  }
}
