import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { configuredOrigin, siteOrigin } from './origin'

const image = { url: '/landing/og.jpg', width: 1200, height: 630, type: 'image/jpeg' }
interface Page {
  path: string
  title: string
  description: string
  // The landing page is on the main domain, the rest is on the game domain.
  landing?: boolean
  hidden?: boolean
  image?: string
}
export async function pageMeta({
  path,
  title,
  description,
  landing,
  hidden,
  image: picture = image.url,
}: Page): Promise<Metadata> {
  const locale = await getLocale()
  const t = await getTranslations('Landing')
  const origin = landing ? siteOrigin() : configuredOrigin()
  const en = origin + (path || '/')
  const ru = origin + '/ru' + path
  const url = locale === 'ru' ? ru : en
  const images = [{ ...image, url: siteOrigin() + picture, alt: 'War of Light. ' + t('clashAlt') }]
  const full = landing ? title : title + ' · War of Light'
  return {
    title: full,
    description,
    ...(hidden
      ? { robots: { index: false, follow: false } }
      : {
          alternates: {
            canonical: url,
            languages: { en, ru, 'x-default': en },
            types: { 'text/plain': configuredOrigin() + '/llms.txt' },
          },
        }),
    openGraph: {
      type: 'website',
      siteName: 'War of Light',
      title: full,
      description,
      url: hidden ? undefined : url,
      locale: locale === 'ru' ? 'ru_RU' : 'en_US',
      alternateLocale: locale === 'ru' ? 'en_US' : 'ru_RU',
      images,
    },
    twitter: { card: 'summary_large_image', title: full, description, images },
  }
}
// Structured data for search engines.
export function gameSchema(locale: string, description: string) {
  const site = siteOrigin()
  return {
    '@context': 'https://schema.org',
    '@type': ['VideoGame', 'WebApplication'],
    name: 'War of Light',
    url: site + (locale === 'ru' ? '/ru' : '/'),
    description,
    image: site + image.url,
    genre: 'Strategy',
    applicationCategory: 'GameApplication',
    gamePlatform: 'Web browser',
    operatingSystem: 'Any',
    inLanguage: ['en', 'ru'],
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }
}
