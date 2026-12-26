import createNextIntlPlugin from 'next-intl/plugin'
import type { NextConfig } from 'next'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')
const config: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  outputFileTracingRoot: process.cwd() + '/..',
  async redirects() {
    // The list of recent battles is part of the Arena now.
    return ['', '/ru'].map((locale) => ({
      source: locale + '/battles',
      destination: locale + '/arena',
      permanent: true,
    }))
  },
  async rewrites() {
    const api = process.env.ARENA_API ?? 'http://127.0.0.1:5173'
    return [{ source: '/api/matches/:path*', destination: api + '/api/matches/:path*' }]
  },
}

export default withNextIntl(config)
