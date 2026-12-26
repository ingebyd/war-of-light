import { hasLocale } from 'next-intl'
import { defineRouting } from 'next-intl/routing'

export const routing = defineRouting({
  locales: ['en', 'ru'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  localeDetection: false,
  localeCookie: false,
  // Pages declare their language versions themselves, with the right domain.
  alternateLinks: false,
})

export function supportedLocale(requested: string | null | undefined) {
  return hasLocale(routing.locales, requested) ? requested : routing.defaultLocale
}
