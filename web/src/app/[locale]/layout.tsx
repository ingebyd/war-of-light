import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { routing } from '../../i18n/routing'
import { OriginProvider } from '../../components/Origin'
import { configuredOrigin, siteOrigin } from '../../server/origin'
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/cyrillic-400.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/manrope/latin-800.css'
import '@fontsource/manrope/cyrillic-500.css'
import '@fontsource/manrope/cyrillic-700.css'
import '@fontsource/manrope/cyrillic-800.css'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import '../globals.css'

export const viewport = { themeColor: '#0b111a' }
export const metadata = {
  title: 'War of Light',
  applicationName: 'War of Light',
  icons: { icon: '/art/war-of-light.png?v=2', apple: '/art/war-of-light.png?v=2' },
}
export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)
  return (
    <html lang={locale}>
      <body>
        <OriginProvider game={configuredOrigin()} site={siteOrigin()}>
          <NextIntlClientProvider>{children}</NextIntlClientProvider>
        </OriginProvider>
      </body>
    </html>
  )
}
